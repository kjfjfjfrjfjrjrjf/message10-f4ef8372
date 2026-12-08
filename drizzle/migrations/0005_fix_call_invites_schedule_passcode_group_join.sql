-- 1. call_invites: block changing anything except status
CREATE OR REPLACE FUNCTION public.guard_call_invite_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.call_id IS DISTINCT FROM OLD.call_id OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION '招待の内容は変更できません';
  END IF;
  IF NEW.status NOT IN ('joined','rejected','left','ringing') THEN
    RAISE EXCEPTION '不正な応答です';
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS guard_call_invite_update ON public.call_invites;
CREATE TRIGGER guard_call_invite_update BEFORE UPDATE ON public.call_invites
  FOR EACH ROW EXECUTE FUNCTION public.guard_call_invite_update();

-- 2. scheduled messages: keep on failure
ALTER TABLE public.scheduled_messages ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE public.scheduled_messages ADD COLUMN IF NOT EXISTS last_error text;
ALTER TABLE public.scheduled_messages ADD COLUMN IF NOT EXISTS failed_at timestamptz;

CREATE OR REPLACE FUNCTION public.deliver_scheduled_messages()
 RETURNS SETOF uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r record; new_id uuid; err text;
BEGIN
  FOR r IN SELECT * FROM public.scheduled_messages
           WHERE send_at <= now() AND failed_at IS NULL
           ORDER BY send_at LIMIT 200 FOR UPDATE SKIP LOCKED LOOP
    IF NOT public.are_friends(r.sender_id, r.receiver_id) THEN
      UPDATE public.scheduled_messages SET failed_at = now(), last_error = '友だちではないため送信できません' WHERE id = r.id;
      CONTINUE;
    END IF;
    BEGIN
      INSERT INTO public.messages (sender_id, receiver_id, body) VALUES (r.sender_id, r.receiver_id, r.body) RETURNING id INTO new_id;
      DELETE FROM public.scheduled_messages WHERE id = r.id;
      RETURN NEXT new_id;
    EXCEPTION WHEN others THEN
      GET STACKED DIAGNOSTICS err = MESSAGE_TEXT;
      UPDATE public.scheduled_messages
        SET attempts = attempts + 1, last_error = left(err, 300),
            failed_at = CASE WHEN attempts + 1 >= 10 THEN now() ELSE NULL END
        WHERE id = r.id;
    END;
  END LOOP;
END; $function$;
REVOKE EXECUTE ON FUNCTION public.deliver_scheduled_messages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_scheduled_messages() TO service_role;

-- 3. passcode attempts: serialize per (call,user)
CREATE OR REPLACE FUNCTION public.verify_call_passcode(c uuid, pw text)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $function$
DECLARE h text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  IF public.call_access(c) = 'denied' THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('passcode:' || c::text || ':' || auth.uid()::text));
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
END; $function$;

-- 4. group codes & join requests
ALTER TABLE public.chat_groups ADD COLUMN IF NOT EXISTS group_code text;

CREATE OR REPLACE FUNCTION public.make_group_code() RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE code text;
BEGIN
  LOOP
    code := upper(substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 15));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.chat_groups WHERE group_code = code);
  END LOOP;
  RETURN code;
END; $$;

UPDATE public.chat_groups SET group_code = public.make_group_code() WHERE group_code IS NULL;
ALTER TABLE public.chat_groups ALTER COLUMN group_code SET DEFAULT public.make_group_code();
ALTER TABLE public.chat_groups ALTER COLUMN group_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS chat_groups_group_code_key ON public.chat_groups (group_code);

CREATE TABLE IF NOT EXISTS public.group_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS group_join_requests_one_pending
  ON public.group_join_requests (group_id, requester_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS group_join_requests_group_status
  ON public.group_join_requests (group_id, status, created_at DESC);
GRANT SELECT ON public.group_join_requests TO authenticated;
GRANT ALL ON public.group_join_requests TO service_role;
ALTER TABLE public.group_join_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "requesters read own join requests" ON public.group_join_requests
  FOR SELECT TO authenticated USING (requester_id = auth.uid());
CREATE POLICY "creators read group join requests" ON public.group_join_requests
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.chat_groups g WHERE g.id = group_id AND g.created_by = auth.uid()));

CREATE OR REPLACE FUNCTION public.request_group_join(_code text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); g uuid; request_id uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  SELECT id INTO g FROM public.chat_groups WHERE group_code = upper(btrim(coalesce(_code, '')));
  IF g IS NULL THEN RAISE EXCEPTION 'グループコードが見つかりません'; END IF;
  IF public.is_group_member(g, me) THEN RAISE EXCEPTION 'すでにグループに参加しています'; END IF;
  IF (SELECT count(*) FROM public.group_join_requests WHERE requester_id = me AND created_at > now() - interval '1 hour') >= 20 THEN
    RAISE EXCEPTION '申請が多すぎます。少し待ってください';
  END IF;
  IF EXISTS (SELECT 1 FROM public.group_join_requests WHERE group_id = g AND requester_id = me AND status = 'pending') THEN
    RAISE EXCEPTION '参加申請は送信済みです';
  END IF;
  INSERT INTO public.group_join_requests (group_id, requester_id) VALUES (g, me) RETURNING id INTO request_id;
  RETURN request_id;
END; $$;

CREATE OR REPLACE FUNCTION public.get_group_join_requests(g uuid)
RETURNS TABLE (request_id uuid, requester_id uuid, requester_name text, requester_avatar text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, r.requester_id, p.display_name, p.avatar_path, r.created_at
  FROM public.group_join_requests r
  JOIN public.chat_groups cg ON cg.id = r.group_id
  JOIN public.profiles p ON p.id = r.requester_id
  WHERE r.group_id = g AND r.status = 'pending' AND cg.created_by = auth.uid()
  ORDER BY r.created_at ASC
$$;

CREATE OR REPLACE FUNCTION public.respond_group_join_request(_request uuid, _accept boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); r record; member_count integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  SELECT r0.* INTO r FROM public.group_join_requests r0
    JOIN public.chat_groups cg ON cg.id = r0.group_id
    WHERE r0.id = _request AND r0.status = 'pending' AND cg.created_by = me
    FOR UPDATE OF r0;
  IF NOT FOUND THEN RAISE EXCEPTION 'この参加申請を処理できません'; END IF;
  IF _accept THEN
    PERFORM 1 FROM public.chat_groups WHERE id = r.group_id FOR UPDATE;
    SELECT count(*) INTO member_count FROM public.group_members WHERE group_id = r.group_id;
    IF member_count >= 50 THEN RAISE EXCEPTION 'グループは50人までです'; END IF;
    INSERT INTO public.group_members (group_id, user_id, added_by)
      VALUES (r.group_id, r.requester_id, me) ON CONFLICT DO NOTHING;
  END IF;
  UPDATE public.group_join_requests SET status = CASE WHEN _accept THEN 'accepted' ELSE 'rejected' END,
    reviewed_at = now() WHERE id = _request;
  RETURN CASE WHEN _accept THEN 'accepted' ELSE 'rejected' END;
END; $$;

CREATE OR REPLACE FUNCTION public.kick_group_member(g uuid, target uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chat_groups WHERE id = g AND created_by = me) THEN
    RAISE EXCEPTION 'グループ作成者だけがメンバーを管理できます';
  END IF;
  IF target = me THEN RAISE EXCEPTION '管理者自身はキックできません'; END IF;
  DELETE FROM public.group_members WHERE group_id = g AND user_id = target;
  IF NOT FOUND THEN RAISE EXCEPTION 'メンバーが見つかりません'; END IF;
END; $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
    'request_group_join(text)','get_group_join_requests(uuid)',
    'respond_group_join_request(uuid, boolean)','kick_group_member(uuid, uuid)',
    'verify_call_passcode(uuid, text)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.make_group_code() FROM PUBLIC, anon, authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.group_join_requests;