CREATE INDEX IF NOT EXISTS messages_sender_time ON public.messages(sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_conversation_time ON public.messages(sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS messages_unread_receiver_sender ON public.messages(receiver_id, sender_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS friend_requests_receiver_status ON public.friend_requests(receiver_id, status, sender_id);

CREATE TABLE public.group_message_reads (
 message_id uuid NOT NULL REFERENCES public.group_messages(id) ON DELETE CASCADE,
 group_id uuid NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 read_at timestamptz,
 PRIMARY KEY (message_id, user_id)
);
GRANT SELECT ON public.group_message_reads TO authenticated;
GRANT ALL ON public.group_message_reads TO service_role;
ALTER TABLE public.group_message_reads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "group members read receipts" ON public.group_message_reads FOR SELECT TO authenticated USING (public.is_group_member(group_id, auth.uid()));
CREATE INDEX group_message_reads_group ON public.group_message_reads(group_id, message_id);
COMMENT ON COLUMN public.group_message_reads.read_at IS 'First read time, immutable. NULL denotes a historical receipt whose original timestamp was not recorded.';
ALTER PUBLICATION supabase_realtime ADD TABLE public.group_message_reads;

CREATE TABLE public.online_sessions (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 session_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY (user_id,session_id)
);
GRANT ALL ON public.online_sessions TO service_role;
ALTER TABLE public.online_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX online_sessions_expiry ON public.online_sessions(user_id,expires_at);
CREATE OR REPLACE FUNCTION public.set_online_session(_session uuid,_online boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
 IF _online THEN
  DELETE FROM public.online_sessions WHERE user_id=auth.uid() AND expires_at<now();
  IF (SELECT count(*) FROM public.online_sessions WHERE user_id=auth.uid())>=20 AND NOT EXISTS(SELECT 1 FROM public.online_sessions WHERE user_id=auth.uid() AND session_id=_session) THEN RAISE EXCEPTION '接続数が多すぎます'; END IF;
  INSERT INTO public.online_sessions(user_id,session_id,expires_at) VALUES(auth.uid(),_session,now()+interval '75 seconds')
  ON CONFLICT(user_id,session_id) DO UPDATE SET expires_at=excluded.expires_at;
 ELSE
  DELETE FROM public.online_sessions WHERE user_id=auth.uid() AND session_id=_session;
 END IF;
 PERFORM public.touch_last_seen();
END; $$;
REVOKE ALL ON FUNCTION public.set_online_session(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_online_session(uuid,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.get_online_friends() RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT DISTINCT s.user_id FROM public.online_sessions s
 WHERE s.expires_at>now() AND (s.user_id=auth.uid() OR EXISTS(
 SELECT 1 FROM public.friend_requests f WHERE f.status='accepted' AND
 ((f.sender_id=auth.uid() AND f.receiver_id=s.user_id) OR (f.receiver_id=auth.uid() AND f.sender_id=s.user_id))
 AND NOT public.is_blocked(auth.uid(),s.user_id)));
$$;
REVOKE ALL ON FUNCTION public.get_online_friends() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_online_friends() TO authenticated;
CREATE OR REPLACE FUNCTION public.ring_online_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; recipient uuid;
BEGIN
 IF TG_OP='UPDATE' AND OLD.expires_at>now() AND NEW.expires_at>now() THEN RETURN NULL; END IF;
 IF TG_OP='DELETE' THEN who:=OLD.user_id; ELSE who:=NEW.user_id; END IF;
 FOR recipient IN
  SELECT who UNION SELECT CASE WHEN f.sender_id=who THEN f.receiver_id ELSE f.sender_id END FROM public.friend_requests f
  WHERE f.status='accepted' AND who IN(f.sender_id,f.receiver_id) AND NOT public.is_blocked(f.sender_id,f.receiver_id)
 LOOP
  PERFORM realtime.send('{}'::jsonb,'online-change','online-inbox-'||recipient::text,true);
 END LOOP;
 RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public.ring_online_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER online_change AFTER INSERT OR UPDATE OR DELETE ON public.online_sessions FOR EACH ROW EXECUTE FUNCTION public.ring_online_change();
CREATE POLICY "own online notifications" ON realtime.messages FOR SELECT TO authenticated USING (realtime.topic()='online-inbox-'||auth.uid()::text);

CREATE TABLE public.account_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reporter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 target_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 reason text NOT NULL CHECK(reason IN('harassment','spam','inappropriate','other')),
 details text NOT NULL DEFAULT '' CHECK(length(details)<=1000),
 status text NOT NULL DEFAULT 'open' CHECK(status IN('open','resolved','dismissed')),
 resolution text NOT NULL DEFAULT '' CHECK(length(resolution)<=1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz,
 CHECK(reporter_id<>target_id)
);
GRANT SELECT ON public.account_reports TO authenticated;
GRANT ALL ON public.account_reports TO service_role;
ALTER TABLE public.account_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "reporter sees own reports" ON public.account_reports FOR SELECT TO authenticated USING(reporter_id=auth.uid());
CREATE POLICY "admins review reports" ON public.account_reports FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE INDEX account_reports_reporter_time ON public.account_reports(reporter_id,created_at DESC);
CREATE UNIQUE INDEX account_reports_open_unique ON public.account_reports(reporter_id,target_id) WHERE status='open';
CREATE OR REPLACE FUNCTION public.submit_account_report(_target uuid,_reason text,_details text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
 IF _target=auth.uid() OR NOT(public.is_related(auth.uid(),_target) OR public.shares_group(auth.uid(),_target) OR EXISTS(SELECT 1 FROM public.blocks WHERE blocker_id=auth.uid() AND blocked_id=_target)) THEN RAISE EXCEPTION 'この相手を通報できません'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('report:'||auth.uid()::text));
 IF (SELECT count(*) FROM public.account_reports WHERE reporter_id=auth.uid() AND created_at>now()-interval '1 hour')>=5 THEN RAISE EXCEPTION '通報は1時間に5件までです'; END IF;
 INSERT INTO public.account_reports(reporter_id,target_id,reason,details) VALUES(auth.uid(),_target,_reason,btrim(coalesce(_details,''))) RETURNING id INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.submit_account_report(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_account_report(uuid,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.resolve_account_report(_report uuid,_status text,_resolution text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION '管理者だけが操作できます'; END IF;
 IF _status NOT IN('resolved','dismissed') OR _status IS NULL THEN RAISE EXCEPTION '不正な状態です'; END IF;
 UPDATE public.account_reports SET status=_status,resolution=btrim(coalesce(_resolution,'')),resolved_at=now() WHERE id=_report AND status='open';
 IF NOT FOUND THEN RAISE EXCEPTION '未対応の通報が見つかりません'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.resolve_account_report(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resolve_account_report(uuid,text,text) TO authenticated;

ALTER TABLE public.messages ADD COLUMN edited_at timestamptz, ADD COLUMN reply_to_id uuid, ADD COLUMN video_duration double precision;
ALTER TABLE public.group_messages ADD COLUMN edited_at timestamptz, ADD COLUMN reply_to_id uuid, ADD COLUMN video_duration double precision;
CREATE INDEX messages_thread_time ON public.messages(reply_to_id,created_at) WHERE reply_to_id IS NOT NULL;
CREATE INDEX group_messages_thread_time ON public.group_messages(reply_to_id,created_at) WHERE reply_to_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.mark_read(friend uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
 UPDATE public.messages SET read_at=now() WHERE sender_id=friend AND receiver_id=auth.uid() AND read_at IS NULL AND deleted_at IS NULL;
 IF FOUND THEN
  INSERT INTO public.user_activity(user_id,last_seen_at) VALUES(auth.uid(),now()) ON CONFLICT(user_id) DO UPDATE SET last_seen_at=GREATEST(public.user_activity.last_seen_at,EXCLUDED.last_seen_at);
 END IF;
END; $$;
DROP FUNCTION public.mark_group_read(uuid);
CREATE FUNCTION public.mark_group_read(g uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_group_member(g,auth.uid()) THEN RAISE EXCEPTION 'このグループに参加していません'; END IF;
 INSERT INTO public.group_message_reads(message_id,group_id,user_id,read_at)
 SELECT m.id,m.group_id,auth.uid(),now() FROM public.group_messages m WHERE m.group_id=g AND m.sender_id<>auth.uid() AND m.deleted_at IS NULL ON CONFLICT(message_id,user_id) DO NOTHING;
 IF FOUND THEN
  INSERT INTO public.user_activity(user_id,last_seen_at) VALUES(auth.uid(),now()) ON CONFLICT(user_id) DO UPDATE SET last_seen_at=GREATEST(public.user_activity.last_seen_at,EXCLUDED.last_seen_at);
 END IF;
 UPDATE public.group_members SET last_read_at=now() WHERE group_id=g AND user_id=auth.uid();
END; $$;
REVOKE ALL ON FUNCTION public.mark_read(uuid),public.mark_group_read(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mark_read(uuid),public.mark_group_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_chat_media(_type text,_size bigint,_duration double precision) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF _size IS NULL OR _size<0 OR _size>5368709120 THEN RAISE EXCEPTION 'ファイルは5GBまでです'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.validate_chat_media(text,bigint,double precision) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.guard_message_extensions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE parent record;
BEGIN
 NEW.edited_at:=NULL;
 IF NEW.image_path IS NOT NULL THEN PERFORM public.validate_chat_media(NEW.file_type,NEW.file_size,NEW.video_duration); END IF;
 IF NEW.reply_to_id IS NOT NULL THEN
  IF TG_TABLE_NAME='messages' THEN
   SELECT * INTO parent FROM public.messages WHERE id=NEW.reply_to_id;
   IF NOT FOUND THEN RAISE EXCEPTION '返信先がありません'; END IF;
   IF parent.deleted_at IS NOT NULL OR parent.reply_to_id IS NOT NULL OR NOT ((parent.sender_id=NEW.sender_id AND parent.receiver_id=NEW.receiver_id) OR (parent.sender_id=NEW.receiver_id AND parent.receiver_id=NEW.sender_id)) THEN RAISE EXCEPTION '同じトークのメッセージにだけ返信できます'; END IF;
  ELSE
   SELECT * INTO parent FROM public.group_messages WHERE id=NEW.reply_to_id;
   IF NOT FOUND THEN RAISE EXCEPTION '返信先がありません'; END IF;
   IF parent.deleted_at IS NOT NULL OR parent.reply_to_id IS NOT NULL OR parent.group_id<>NEW.group_id THEN RAISE EXCEPTION '同じグループのメッセージにだけ返信できます'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_message_extensions() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER validate_extensions BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.guard_message_extensions();
CREATE TRIGGER validate_extensions BEFORE INSERT ON public.group_messages FOR EACH ROW EXECUTE FUNCTION public.guard_message_extensions();
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.limit_group_messages()'::regprocedure) INTO definition;
 definition:=replace(definition,'NEW.file_size > 52428800','NEW.file_size > 5368709120');
 definition:=replace(definition,'ファイルは50MBまでです','ファイルは5GBまでです');
 EXECUTE definition;
END; $$;
CREATE OR REPLACE FUNCTION public.edit_chat_message(_kind text,_id uuid,_body text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE clean text:=btrim(coalesce(_body,''));
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
 IF length(clean)<1 OR length(clean)>1000 THEN RAISE EXCEPTION 'メッセージは1〜1000文字で入力してください'; END IF;
 IF _kind='friend' THEN
  UPDATE public.messages SET body=clean,edited_at=now() WHERE id=_id AND sender_id=auth.uid() AND deleted_at IS NULL AND public.are_friends(sender_id,receiver_id);
 ELSIF _kind='group' THEN
  UPDATE public.group_messages SET body=clean,edited_at=now() WHERE id=_id AND sender_id=auth.uid() AND deleted_at IS NULL AND public.is_group_member(group_id,auth.uid());
 ELSE RAISE EXCEPTION '不正なトークです'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION '自分のメッセージだけ編集できます'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.edit_chat_message(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edit_chat_message(text,uuid,text) TO authenticated;
COMMENT ON COLUMN public.messages.reply_to_id IS 'Root message in this conversation; validated on insert, no copied message body.';
COMMENT ON COLUMN public.group_messages.reply_to_id IS 'Root message in this group; validated on insert, no copied message body.';