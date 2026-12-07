CREATE TABLE public.chat_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.group_members (
  group_id uuid NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  added_by uuid,
  muted boolean NOT NULL DEFAULT false,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user ON public.group_members (user_id);
CREATE TABLE public.group_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  body text NOT NULL DEFAULT '',
  image_path text,
  file_name text,
  file_type text,
  file_size bigint,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX group_messages_group_time ON public.group_messages (group_id, created_at);
CREATE INDEX group_messages_sender_time ON public.group_messages (sender_id, created_at);

GRANT SELECT ON public.chat_groups TO authenticated;
GRANT ALL ON public.chat_groups TO service_role;
GRANT SELECT ON public.group_members TO authenticated;
GRANT ALL ON public.group_members TO service_role;
GRANT SELECT, INSERT ON public.group_messages TO authenticated;
GRANT ALL ON public.group_messages TO service_role;

ALTER TABLE public.chat_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_group_member(g uuid, u uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.group_members WHERE group_id = g AND user_id = u);
$$;
CREATE OR REPLACE FUNCTION public.shares_group(a uuid, b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.group_members x JOIN public.group_members y ON x.group_id = y.group_id
    WHERE x.user_id = a AND y.user_id = b);
$$;
CREATE OR REPLACE FUNCTION public.group_path_member(path text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE parts text[] := string_to_array(path, '/');
BEGIN
  IF array_length(parts, 1) < 3 OR parts[1] <> 'g' OR parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  RETURN public.is_group_member(parts[2]::uuid, auth.uid());
END; $$;
REVOKE EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.shares_group(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.group_path_member(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shares_group(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.group_path_member(text) TO authenticated;

CREATE POLICY "members see group" ON public.chat_groups FOR SELECT TO authenticated
  USING (public.is_group_member(id, auth.uid()));
CREATE POLICY "members see members" ON public.group_members FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));
CREATE POLICY "members read messages" ON public.group_messages FOR SELECT TO authenticated
  USING (public.is_group_member(group_id, auth.uid()));
CREATE POLICY "members send messages" ON public.group_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND public.is_group_member(group_id, auth.uid()));

CREATE POLICY "see group mates" ON public.profiles FOR SELECT TO authenticated
  USING (public.shares_group(auth.uid(), id));

CREATE OR REPLACE FUNCTION public.clean_group_name(n text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT left(btrim(regexp_replace(coalesce(n, ''), '[[:cntrl:]<>]', '', 'g')), 30);
$$;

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

CREATE OR REPLACE FUNCTION public.add_group_members(g uuid, _members uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); m uuid; ids uuid[]; added integer;
BEGIN
  IF NOT public.is_group_member(g, me) THEN RAISE EXCEPTION 'このグループのメンバーではありません'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO ids FROM unnest(_members) x
    WHERE NOT EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = g AND gm.user_id = x);
  IF array_length(ids, 1) IS NULL THEN RETURN 0; END IF;
  IF (SELECT count(*) FROM public.group_members WHERE group_id = g) + array_length(ids, 1) > 50 THEN
    RAISE EXCEPTION 'グループは50人までです';
  END IF;
  FOREACH m IN ARRAY ids LOOP
    IF NOT public.are_friends(me, m) THEN RAISE EXCEPTION 'フレンドだけを追加できます'; END IF;
  END LOOP;
  INSERT INTO public.group_members (group_id, user_id, added_by) SELECT g, x, me FROM unnest(ids) x;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END; $$;

CREATE OR REPLACE FUNCTION public.leave_group(g uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.group_members WHERE group_id = g AND user_id = auth.uid();
  IF NOT EXISTS (SELECT 1 FROM public.group_members WHERE group_id = g) THEN
    DELETE FROM public.chat_groups WHERE id = g;
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.rename_group(g uuid, _name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n text := public.clean_group_name(_name);
BEGIN
  IF NOT public.is_group_member(g, auth.uid()) THEN RAISE EXCEPTION 'このグループのメンバーではありません'; END IF;
  IF n = '' THEN RAISE EXCEPTION 'グループ名を入力してください'; END IF;
  UPDATE public.chat_groups SET name = n WHERE id = g;
END; $$;

CREATE OR REPLACE FUNCTION public.mark_group_read(g uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.group_members SET last_read_at = now() WHERE group_id = g AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.set_group_muted(g uuid, m boolean) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.group_members SET muted = m WHERE group_id = g AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.delete_my_group_message(m uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old_path text;
BEGIN
  SELECT image_path INTO old_path FROM public.group_messages WHERE id = m AND sender_id = auth.uid() AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION '削除できません'; END IF;
  UPDATE public.group_messages SET body = '', image_path = NULL, file_name = NULL, file_type = NULL, file_size = NULL, deleted_at = now()
    WHERE id = m;
  RETURN old_path;
END; $$;

-- Group roster: send a friend request to someone you share a group with
CREATE OR REPLACE FUNCTION public.send_friend_request_to_member(target uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); existing record;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  IF target = me THEN RAISE EXCEPTION '自分には送れません'; END IF;
  IF NOT public.shares_group(me, target) OR public.is_blocked(me, target) THEN RAISE EXCEPTION '同じグループのメンバーにだけ送れます'; END IF;
  IF (SELECT count(*) FROM public.friend_request_attempts WHERE user_id = me AND created_at > now() - interval '1 minute') >= 10 THEN
    RAISE EXCEPTION '操作が速すぎます。少し待ってからお試しください';
  END IF;
  INSERT INTO public.friend_request_attempts (user_id, success) VALUES (me, true);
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

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['create_group(text, uuid[])','add_group_members(uuid, uuid[])','leave_group(uuid)','rename_group(uuid, text)','mark_group_read(uuid)','set_group_muted(uuid, boolean)','delete_my_group_message(uuid)','send_friend_request_to_member(uuid)'] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.limit_group_messages() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.body := btrim(coalesce(NEW.body, ''));
  NEW.deleted_at := NULL;
  NEW.created_at := now();
  IF NEW.image_path IS NOT NULL AND NEW.image_path NOT LIKE 'g/' || NEW.group_id::text || '/%' THEN
    RAISE EXCEPTION '不正なファイルです';
  END IF;
  IF NEW.image_path IS NULL THEN NEW.file_name := NULL; NEW.file_type := NULL; NEW.file_size := NULL; END IF;
  NEW.file_name := left(regexp_replace(coalesce(NEW.file_name, ''), '[[:cntrl:]<>/\\]', '', 'g'), 120);
  IF NEW.file_name = '' THEN NEW.file_name := NULL; END IF;
  IF NEW.file_size IS NOT NULL AND (NEW.file_size < 0 OR NEW.file_size > 52428800) THEN RAISE EXCEPTION 'ファイルは50MBまでです'; END IF;
  IF (length(NEW.body) = 0 AND NEW.image_path IS NULL) OR length(NEW.body) > 1000 THEN
    RAISE EXCEPTION 'メッセージは1〜1000文字で入力してください';
  END IF;
  IF (SELECT count(*) FROM public.group_messages WHERE sender_id = NEW.sender_id AND created_at > now() - interval '10 seconds') >= 10 THEN
    RAISE EXCEPTION '送信が速すぎます。少し待ってください';
  END IF;
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.limit_group_messages() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER limit_group_messages BEFORE INSERT ON public.group_messages FOR EACH ROW EXECUTE FUNCTION public.limit_group_messages();

CREATE POLICY "group files upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-images' AND public.group_path_member(name));
CREATE POLICY "group files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-images' AND public.group_path_member(name));
CREATE POLICY "group files delete own" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'chat-images' AND owner_id = auth.uid()::text AND public.group_path_member(name));
CREATE POLICY "group mates avatars" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND public.shares_group(auth.uid(), ((storage.foldername(name))[1])::uuid));

ALTER PUBLICATION supabase_realtime ADD TABLE public.group_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.group_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_groups;