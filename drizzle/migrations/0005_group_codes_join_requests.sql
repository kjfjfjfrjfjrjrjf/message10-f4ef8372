-- Group join-by-code and creator-admin controls.
ALTER TABLE public.chat_groups ADD COLUMN IF NOT EXISTS group_code text;

CREATE OR REPLACE FUNCTION public.make_group_code() RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = public AS $$
DECLARE code text;
BEGIN
  LOOP
    code := upper(substr(encode(gen_random_bytes(12), 'base64'), 1, 15));
    code := regexp_replace(code, '[^A-Z0-9]', 'A', 'g');
    EXIT WHEN length(code) = 15 AND NOT EXISTS (SELECT 1 FROM public.chat_groups WHERE group_code = code);
  END LOOP;
  RETURN code;
END; $$;

UPDATE public.chat_groups
SET group_code = upper(substr(replace(id::text, '-', ''), 1, 15))
WHERE group_code IS NULL;
ALTER TABLE public.chat_groups ALTER COLUMN group_code SET DEFAULT public.make_group_code();
ALTER TABLE public.chat_groups ALTER COLUMN group_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS chat_groups_group_code_key ON public.chat_groups (group_code);

CREATE TABLE IF NOT EXISTS public.group_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  UNIQUE (group_id, requester_id, status)
);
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

CREATE OR REPLACE FUNCTION public.create_group(_name text, _members uuid[]) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); g uuid; n text := public.clean_group_name(_name); m uuid; ids uuid[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  IF n = '' THEN RAISE EXCEPTION 'グループ名を入力してください'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO ids FROM unnest(_members) x WHERE x <> me;
  IF array_length(ids, 1) IS NULL THEN RAISE EXCEPTION 'メンバーを1人以上選んでください'; END IF;
  IF array_length(ids, 1) > 49 THEN RAISE EXCEPTION 'グループは50人までです'; END IF;
  IF (SELECT count(*) FROM public.chat_groups WHERE created_by = me AND created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'グループを作りすぎです。少し待ってください';
  END IF;
  FOREACH m IN ARRAY ids LOOP
    IF NOT public.are_friends(me, m) THEN RAISE EXCEPTION 'フレンドだけを追加できます'; END IF;
  END LOOP;
  INSERT INTO public.chat_groups (name, created_by) VALUES (n, me) RETURNING id INTO g;
  INSERT INTO public.group_members (group_id, user_id, added_by) VALUES (g, me, me);
  INSERT INTO public.group_members (group_id, user_id, added_by) SELECT g, x, me FROM unnest(ids) x;
  RETURN g;
END; $$;

CREATE OR REPLACE FUNCTION public.request_group_join(_code text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); g uuid; request_id uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  SELECT id INTO g FROM public.chat_groups WHERE group_code = upper(btrim(_code));
  IF g IS NULL THEN RAISE EXCEPTION 'グループコードが見つかりません'; END IF;
  IF public.is_group_member(g, me) THEN RAISE EXCEPTION 'すでにグループに参加しています'; END IF;
  IF EXISTS (SELECT 1 FROM public.group_join_requests WHERE group_id = g AND requester_id = me AND status = 'pending') THEN
    RAISE EXCEPTION '参加申請は送信済みです';
  END IF;
  INSERT INTO public.group_join_requests (group_id, requester_id) VALUES (g, me)
    RETURNING id INTO request_id;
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
  SELECT r0.* INTO r FROM public.group_join_requests r0
  JOIN public.chat_groups cg ON cg.id = r0.group_id
  WHERE r0.id = _request AND r0.status = 'pending' AND cg.created_by = me;
  IF NOT FOUND THEN RAISE EXCEPTION 'この参加申請を処理できません'; END IF;
  IF _accept THEN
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
  IF NOT EXISTS (SELECT 1 FROM public.chat_groups WHERE id = g AND created_by = me) THEN
    RAISE EXCEPTION 'グループ作成者だけがメンバーを管理できます';
  END IF;
  IF target = me THEN RAISE EXCEPTION '管理者自身はキックできません'; END IF;
  DELETE FROM public.group_members WHERE group_id = g AND user_id = target;
  IF NOT FOUND THEN RAISE EXCEPTION 'メンバーが見つかりません'; END IF;
END; $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY[
    'make_group_code()','request_group_join(text)','get_group_join_requests(uuid)',
    'respond_group_join_request(uuid, boolean)','kick_group_member(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

ALTER PUBLICATION supabase_realtime ADD TABLE public.group_join_requests;
