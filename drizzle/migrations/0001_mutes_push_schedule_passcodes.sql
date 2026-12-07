CREATE TABLE public.friend_mutes (
  user_id uuid NOT NULL,
  friend_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);
GRANT SELECT, INSERT, DELETE ON public.friend_mutes TO authenticated;
GRANT ALL ON public.friend_mutes TO service_role;
ALTER TABLE public.friend_mutes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own mutes read" ON public.friend_mutes FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own mutes add" ON public.friend_mutes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own mutes remove" ON public.friend_mutes FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, DELETE ON public.push_subscriptions TO authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own subs read" ON public.push_subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own subs remove" ON public.push_subscriptions FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.save_push_subscription(_endpoint text, _p256dh text, _auth text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  IF _endpoint !~ '^https://' OR length(_endpoint) > 1000 OR length(_p256dh) > 200 OR length(_auth) > 100 THEN RAISE EXCEPTION '不正な通知設定です'; END IF;
  DELETE FROM public.push_subscriptions WHERE endpoint = _endpoint;
  IF (SELECT count(*) FROM public.push_subscriptions WHERE user_id = auth.uid()) >= 10 THEN
    DELETE FROM public.push_subscriptions WHERE id IN (SELECT id FROM public.push_subscriptions WHERE user_id = auth.uid() ORDER BY created_at LIMIT 1);
  END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (auth.uid(), _endpoint, _p256dh, _auth);
END; $$;
REVOKE EXECUTE ON FUNCTION public.save_push_subscription(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_push_subscription(text, text, text) TO authenticated;

CREATE TABLE public.push_sent (
  key text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.push_sent TO service_role;
ALTER TABLE public.push_sent ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.scheduled_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  receiver_id uuid NOT NULL,
  body text NOT NULL,
  send_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scheduled_messages_due ON public.scheduled_messages (send_at);
GRANT SELECT, INSERT, DELETE ON public.scheduled_messages TO authenticated;
GRANT ALL ON public.scheduled_messages TO service_role;
ALTER TABLE public.scheduled_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own scheduled read" ON public.scheduled_messages FOR SELECT TO authenticated USING (sender_id = auth.uid());
CREATE POLICY "own scheduled add" ON public.scheduled_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND public.are_friends(sender_id, receiver_id));
CREATE POLICY "own scheduled remove" ON public.scheduled_messages FOR DELETE TO authenticated USING (sender_id = auth.uid());

CREATE OR REPLACE FUNCTION public.check_scheduled_message() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.body := btrim(coalesce(NEW.body, ''));
  IF length(NEW.body) = 0 OR length(NEW.body) > 1000 THEN RAISE EXCEPTION 'メッセージは1〜1000文字で入力してください'; END IF;
  IF NEW.send_at < now() + interval '30 seconds' THEN RAISE EXCEPTION '送信時間は今より後にしてください'; END IF;
  IF NEW.send_at > now() + interval '365 days' THEN RAISE EXCEPTION '予約は1年先までです'; END IF;
  IF (SELECT count(*) FROM public.scheduled_messages WHERE sender_id = NEW.sender_id) >= 50 THEN RAISE EXCEPTION '予約は50件までです'; END IF;
  NEW.created_at := now();
  RETURN NEW;
END; $$;
CREATE TRIGGER check_scheduled BEFORE INSERT ON public.scheduled_messages FOR EACH ROW EXECUTE FUNCTION public.check_scheduled_message();

CREATE OR REPLACE FUNCTION public.deliver_scheduled_messages() RETURNS SETOF uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; new_id uuid;
BEGIN
  FOR r IN SELECT * FROM public.scheduled_messages WHERE send_at <= now() ORDER BY send_at LIMIT 200 FOR UPDATE SKIP LOCKED LOOP
    DELETE FROM public.scheduled_messages WHERE id = r.id;
    IF public.are_friends(r.sender_id, r.receiver_id) THEN
      BEGIN
        INSERT INTO public.messages (sender_id, receiver_id, body) VALUES (r.sender_id, r.receiver_id, r.body) RETURNING id INTO new_id;
        RETURN NEXT new_id;
      EXCEPTION WHEN others THEN NULL;
      END;
    END IF;
  END LOOP;
END; $$;
REVOKE EXECUTE ON FUNCTION public.deliver_scheduled_messages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_scheduled_messages() TO service_role;

CREATE TABLE public.call_passcodes (
  call_id uuid PRIMARY KEY REFERENCES public.calls(id) ON DELETE CASCADE,
  passcode_hash text NOT NULL
);
GRANT ALL ON public.call_passcodes TO service_role;
ALTER TABLE public.call_passcodes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.call_passes (
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  PRIMARY KEY (call_id, user_id)
);
GRANT ALL ON public.call_passes TO service_role;
ALTER TABLE public.call_passes ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.call_pass_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.call_pass_attempts TO service_role;
ALTER TABLE public.call_pass_attempts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.set_call_passcode(c uuid, pw text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.calls WHERE id = c AND host_id = auth.uid()) THEN RAISE EXCEPTION 'ホストだけが設定できます'; END IF;
  IF length(pw) < 4 OR length(pw) > 20 THEN RAISE EXCEPTION 'パスワードは4〜20文字にしてください'; END IF;
  INSERT INTO public.call_passcodes (call_id, passcode_hash) VALUES (c, extensions.crypt(pw, extensions.gen_salt('bf')))
  ON CONFLICT (call_id) DO UPDATE SET passcode_hash = EXCLUDED.passcode_hash;
END; $$;
REVOKE EXECUTE ON FUNCTION public.set_call_passcode(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_call_passcode(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.call_access(c uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.calls WHERE id = c AND host_id = auth.uid()) THEN 'ok'
    WHEN NOT EXISTS (SELECT 1 FROM public.call_invites WHERE call_id = c AND user_id = auth.uid() AND status <> 'rejected') THEN 'denied'
    WHEN NOT EXISTS (SELECT 1 FROM public.call_passcodes WHERE call_id = c) THEN 'ok'
    WHEN EXISTS (SELECT 1 FROM public.call_passes WHERE call_id = c AND user_id = auth.uid()) THEN 'ok'
    ELSE 'passcode' END;
$$;
REVOKE EXECUTE ON FUNCTION public.call_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_access(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_call_passcode(c uuid, pw text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE h text;
BEGIN
  IF public.call_access(c) = 'denied' THEN RETURN false; END IF;
  IF (SELECT count(*) FROM public.call_pass_attempts WHERE call_id = c AND user_id = auth.uid() AND created_at > now() - interval '10 minutes') >= 5 THEN
    RAISE EXCEPTION '入力回数が多すぎます。10分後にもう一度試してください';
  END IF;
  INSERT INTO public.call_pass_attempts (call_id, user_id) VALUES (c, auth.uid());
  SELECT passcode_hash INTO h FROM public.call_passcodes WHERE call_id = c;
  IF h IS NULL OR h = extensions.crypt(coalesce(pw, ''), h) THEN
    INSERT INTO public.call_passes (call_id, user_id) VALUES (c, auth.uid()) ON CONFLICT DO NOTHING;
    RETURN true;
  END IF;
  RETURN false;
END; $$;
REVOKE EXECUTE ON FUNCTION public.verify_call_passcode(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_call_passcode(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.call_participants(c uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT host_id FROM public.calls WHERE id = c AND public.call_access(c) = 'ok'
  UNION
  SELECT i.user_id FROM public.call_invites i
  WHERE i.call_id = c AND i.status <> 'rejected' AND public.call_access(c) = 'ok'
    AND (NOT EXISTS (SELECT 1 FROM public.call_passcodes p WHERE p.call_id = c)
         OR EXISTS (SELECT 1 FROM public.call_passes s WHERE s.call_id = c AND s.user_id = i.user_id));
$$;
REVOKE EXECUTE ON FUNCTION public.call_participants(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_participants(uuid) TO authenticated;