CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'ユーザー',
  friend_code text NOT NULL UNIQUE,
  avatar_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.friend_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  receiver_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sender_id, receiver_id)
);
GRANT SELECT, UPDATE, DELETE ON public.friend_requests TO authenticated;
GRANT ALL ON public.friend_requests TO service_role;
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "see own requests" ON public.friend_requests FOR SELECT TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
CREATE POLICY "receiver responds" ON public.friend_requests FOR UPDATE TO authenticated
  USING (auth.uid() = receiver_id AND status = 'pending') WITH CHECK (auth.uid() = receiver_id AND status IN ('accepted','rejected'));
CREATE POLICY "either deletes" ON public.friend_requests FOR DELETE TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

CREATE TABLE public.blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL,
  blocked_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (blocker_id, blocked_id)
);
GRANT SELECT, INSERT, DELETE ON public.blocks TO authenticated;
GRANT ALL ON public.blocks TO service_role;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own blocks read" ON public.blocks FOR SELECT TO authenticated USING (blocker_id = auth.uid());
CREATE POLICY "own blocks add" ON public.blocks FOR INSERT TO authenticated WITH CHECK (blocker_id = auth.uid() AND blocked_id <> auth.uid());
CREATE POLICY "own blocks remove" ON public.blocks FOR DELETE TO authenticated USING (blocker_id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_blocked(a uuid, b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.blocks WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a));
$$;
CREATE OR REPLACE FUNCTION public.are_friends(a uuid, b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.friend_requests WHERE status='accepted'
    AND ((sender_id=a AND receiver_id=b) OR (sender_id=b AND receiver_id=a)))
    AND NOT public.is_blocked(a, b);
$$;
CREATE OR REPLACE FUNCTION public.is_related(a uuid, b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a = b OR EXISTS (SELECT 1 FROM public.friend_requests WHERE (sender_id=a AND receiver_id=b) OR (sender_id=b AND receiver_id=a));
$$;
REVOKE EXECUTE ON FUNCTION public.is_blocked(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.are_friends(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.are_friends(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.is_related(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_related(uuid, uuid) TO authenticated;

CREATE POLICY "see self and related" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR EXISTS (SELECT 1 FROM public.friend_requests f
    WHERE (f.sender_id = auth.uid() AND f.receiver_id = profiles.id) OR (f.receiver_id = auth.uid() AND f.sender_id = profiles.id)));
CREATE POLICY "see blocked people" ON public.profiles FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = auth.uid() AND b.blocked_id = profiles.id));
CREATE POLICY "update self" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.prevent_code_change() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.friend_code := OLD.friend_code; RETURN NEW; END; $$;
CREATE TRIGGER keep_code BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.prevent_code_change();

CREATE OR REPLACE FUNCTION public.clean_display_name() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.display_name := left(btrim(regexp_replace(NEW.display_name, '[[:cntrl:]<>]', '', 'g')), 30);
  IF NEW.display_name = '' THEN NEW.display_name := 'ユーザー'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER clean_name BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.clean_display_name();

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c text;
BEGIN
  LOOP
    c := lpad((floor(random()*10000000000))::bigint::text, 10, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.profiles WHERE friend_code = c);
  END LOOP;
  INSERT INTO public.profiles (id, display_name, friend_code)
  VALUES (NEW.id, left(COALESCE(NULLIF(NEW.raw_user_meta_data->>'display_name',''), NULLIF(NEW.raw_user_meta_data->>'full_name',''), NULLIF(NEW.raw_user_meta_data->>'name',''), 'ユーザー'), 30), c);
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.friend_request_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  success boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.friend_request_attempts TO service_role;
ALTER TABLE public.friend_request_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX friend_request_attempts_user_time ON public.friend_request_attempts (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.send_friend_request(code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target uuid; me uuid := auth.uid(); existing record; fails int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  SELECT count(*) INTO fails FROM public.friend_request_attempts
    WHERE user_id = me AND NOT success AND created_at > now() - interval '15 minutes';
  IF fails >= 5 THEN RAISE EXCEPTION '試行回数が多すぎます。15分ほど待ってからお試しください'; END IF;
  IF (SELECT count(*) FROM public.friend_request_attempts WHERE user_id = me AND created_at > now() - interval '1 minute') >= 10 THEN
    RAISE EXCEPTION '操作が速すぎます。少し待ってからお試しください';
  END IF;
  IF trim(code) !~ '^[0-9]{10}$' THEN
    INSERT INTO public.friend_request_attempts (user_id, success) VALUES (me, false);
    RETURN 'invalid';
  END IF;
  SELECT id INTO target FROM public.profiles WHERE friend_code = trim(code);
  IF target IS NULL OR public.is_blocked(me, target) THEN
    INSERT INTO public.friend_request_attempts (user_id, success) VALUES (me, false);
    RETURN 'notfound';
  END IF;
  INSERT INTO public.friend_request_attempts (user_id, success) VALUES (me, true);
  IF target = me THEN RAISE EXCEPTION '自分のコードです'; END IF;
  SELECT * INTO existing FROM public.friend_requests WHERE (sender_id=me AND receiver_id=target) OR (sender_id=target AND receiver_id=me);
  IF FOUND THEN
    IF existing.status = 'accepted' THEN RAISE EXCEPTION 'すでにフレンドです'; END IF;
    IF existing.status = 'pending' AND existing.sender_id = target THEN
      UPDATE public.friend_requests SET status='accepted' WHERE id = existing.id; RETURN 'accepted';
    END IF;
    IF existing.status = 'pending' THEN RAISE EXCEPTION 'すでに申請済みです'; END IF;
    DELETE FROM public.friend_requests WHERE id = existing.id;
  END IF;
  INSERT INTO public.friend_requests (sender_id, receiver_id) VALUES (me, target);
  RETURN 'sent';
END; $$;
REVOKE EXECUTE ON FUNCTION public.send_friend_request(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_friend_request(text) TO authenticated;

CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  receiver_id uuid NOT NULL,
  body text NOT NULL,
  image_path text,
  read_at timestamptz,
  file_name text,
  file_type text,
  file_size bigint,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.messages TO authenticated;
GRANT ALL ON public.messages TO service_role;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own msgs" ON public.messages FOR SELECT TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
CREATE POLICY "send to friends" ON public.messages FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = sender_id AND public.are_friends(sender_id, receiver_id));

CREATE OR REPLACE FUNCTION public.limit_messages() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.body := btrim(coalesce(NEW.body, ''));
  NEW.read_at := NULL;
  NEW.deleted_at := NULL;
  IF NEW.image_path IS NOT NULL AND NEW.image_path NOT LIKE NEW.sender_id::text || '/' || NEW.receiver_id::text || '/%' THEN
    RAISE EXCEPTION '不正なファイルです';
  END IF;
  IF NEW.image_path IS NULL THEN NEW.file_name := NULL; NEW.file_type := NULL; NEW.file_size := NULL; END IF;
  NEW.file_name := left(regexp_replace(coalesce(NEW.file_name, ''), '[[:cntrl:]<>"/\\]', '', 'g'), 120);
  IF NEW.file_name = '' THEN NEW.file_name := NULL; END IF;
  NEW.file_type := left(NEW.file_type, 100);
  IF (length(NEW.body) = 0 AND NEW.image_path IS NULL) OR length(NEW.body) > 1000 THEN
    RAISE EXCEPTION 'メッセージは1〜1000文字で入力してください';
  END IF;
  NEW.created_at := now();
  IF (SELECT count(*) FROM public.messages WHERE sender_id = NEW.sender_id AND created_at > now() - interval '10 seconds') >= 10 THEN
    RAISE EXCEPTION '送信が速すぎます。少し待ってください';
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.limit_messages() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER limit_msgs BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.limit_messages();

CREATE OR REPLACE FUNCTION public.mark_read(friend uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.messages SET read_at = now()
  WHERE sender_id = friend AND receiver_id = auth.uid() AND read_at IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.mark_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_my_message(m uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old_path text;
BEGIN
  SELECT image_path INTO old_path FROM public.messages WHERE id = m AND sender_id = auth.uid() AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION '削除できないメッセージです'; END IF;
  UPDATE public.messages SET body = '', image_path = NULL, file_name = NULL, file_type = NULL, file_size = NULL, deleted_at = now()
  WHERE id = m AND sender_id = auth.uid();
  RETURN old_path;
END; $$;
REVOKE EXECUTE ON FUNCTION public.delete_my_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_message(uuid) TO authenticated;

CREATE TABLE public.calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'video',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.calls TO authenticated;
GRANT ALL ON public.calls TO service_role;
ALTER TABLE public.calls ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.call_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'ringing',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.call_invites TO authenticated;
GRANT ALL ON public.call_invites TO service_role;
ALTER TABLE public.call_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "host creates" ON public.calls FOR INSERT TO authenticated WITH CHECK (host_id = auth.uid());
CREATE POLICY "host or invited reads" ON public.calls FOR SELECT TO authenticated
  USING (host_id = auth.uid() OR EXISTS (SELECT 1 FROM public.call_invites i WHERE i.call_id = calls.id AND i.user_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.is_call_host(c uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.calls WHERE id = c AND host_id = auth.uid());
$$;
REVOKE EXECUTE ON FUNCTION public.is_call_host(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_call_host(uuid) TO authenticated;
CREATE POLICY "host invites friends" ON public.call_invites FOR INSERT TO authenticated
  WITH CHECK (public.is_call_host(call_id) AND public.are_friends(auth.uid(), user_id));
CREATE POLICY "invitee or host reads" ON public.call_invites FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_call_host(call_id));
CREATE POLICY "invitee responds" ON public.call_invites FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND status IN ('joined','rejected','left','ringing'));

CREATE OR REPLACE FUNCTION public.guard_calls() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.kind NOT IN ('video','audio') THEN RAISE EXCEPTION '不正な通話種別です'; END IF;
  NEW.created_at := now();
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_calls BEFORE INSERT ON public.calls FOR EACH ROW EXECUTE FUNCTION public.guard_calls();

CREATE TABLE public.notification_settings (
  user_id uuid PRIMARY KEY,
  messages boolean NOT NULL DEFAULT true,
  calls boolean NOT NULL DEFAULT true,
  ringtone boolean NOT NULL DEFAULT true,
  friend_requests boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.notification_settings TO authenticated;
GRANT ALL ON public.notification_settings TO service_role;
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own settings read" ON public.notification_settings FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own settings add" ON public.notification_settings FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own settings change" ON public.notification_settings FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "chat images upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-images' AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.are_friends(auth.uid(), ((storage.foldername(name))[2])::uuid));
CREATE POLICY "chat images read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-images' AND auth.uid()::text IN ((storage.foldername(name))[1], (storage.foldername(name))[2]));
CREATE POLICY "chat files delete own" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'chat-images' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatar upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatar update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatar delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatar read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND public.is_related(auth.uid(), ((storage.foldername(name))[1])::uuid));

ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.friend_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.call_invites;