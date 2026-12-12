CREATE OR REPLACE FUNCTION public.are_friends(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT (auth.uid() IS NULL OR auth.uid() IN (a, b))
    AND EXISTS (SELECT 1 FROM public.friend_requests WHERE status='accepted'
      AND ((sender_id=a AND receiver_id=b) OR (sender_id=b AND receiver_id=a)))
    AND NOT public.is_blocked(a, b);
$f$;

CREATE OR REPLACE FUNCTION public.is_blocked(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN auth.uid() IS NOT NULL AND auth.uid() NOT IN (a, b) THEN true
    ELSE EXISTS (SELECT 1 FROM public.blocks WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a)) END;
$f$;

CREATE OR REPLACE FUNCTION public.is_related(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT (auth.uid() IS NULL OR auth.uid() IN (a, b))
    AND (a = b OR EXISTS (SELECT 1 FROM public.friend_requests WHERE (sender_id=a AND receiver_id=b) OR (sender_id=b AND receiver_id=a)));
$f$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$f$;

DROP POLICY IF EXISTS "host or invited reads" ON public.calls;
CREATE POLICY "host or invited reads" ON public.calls FOR SELECT TO authenticated USING (
  host_id = (select auth.uid()) OR EXISTS (SELECT 1 FROM public.call_invites i
    WHERE i.call_id = calls.id AND i.user_id = (select auth.uid()) AND i.status <> 'rejected'));

CREATE OR REPLACE FUNCTION public.save_push_subscription(_endpoint text, _p256dh text, _auth text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  IF _endpoint !~ '^https://[A-Za-z0-9.-]+/[^\s\\]*$' OR length(_endpoint) > 1000 OR length(_p256dh) > 200 OR length(_auth) > 100 THEN RAISE EXCEPTION '不正な通知設定です'; END IF;
  IF substring(_endpoint from '^https://([A-Za-z0-9.-]+)/') !~* '(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$' THEN RAISE EXCEPTION '不正な通知設定です'; END IF;
  IF EXISTS (SELECT 1 FROM public.push_subscriptions WHERE endpoint = _endpoint AND user_id <> auth.uid()) THEN
    RAISE EXCEPTION 'この端末の通知は別のアカウントで使われています。通知を一度オフにしてからやり直してください';
  END IF;
  DELETE FROM public.push_subscriptions WHERE endpoint = _endpoint AND user_id = auth.uid();
  IF (SELECT count(*) FROM public.push_subscriptions WHERE user_id = auth.uid()) >= 10 THEN
    DELETE FROM public.push_subscriptions WHERE id IN (SELECT id FROM public.push_subscriptions WHERE user_id = auth.uid() ORDER BY created_at LIMIT 1);
  END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (auth.uid(), _endpoint, _p256dh, _auth);
END; $f$;

CREATE OR REPLACE FUNCTION public.deliver_scheduled_messages_for(_sender uuid) RETURNS SETOF uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE r record; new_id uuid; err text;
BEGIN
  FOR r IN SELECT * FROM public.scheduled_messages
           WHERE sender_id = _sender AND send_at <= now() AND failed_at IS NULL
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
      UPDATE public.scheduled_messages SET attempts = attempts + 1, last_error = left(err, 300),
        failed_at = CASE WHEN attempts + 1 >= 10 THEN now() ELSE NULL END WHERE id = r.id;
    END;
  END LOOP;
END; $f$;
REVOKE EXECUTE ON FUNCTION public.deliver_scheduled_messages_for(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_scheduled_messages_for(uuid) TO service_role;
REVOKE EXECUTE ON FUNCTION public.deliver_scheduled_messages() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deliver_scheduled_messages() TO service_role;

CREATE OR REPLACE FUNCTION public.get_group_join_requests(g uuid)
 RETURNS TABLE(request_id uuid, requester_id uuid, requester_name text, requester_avatar text, created_at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT r.id, r.requester_id, p.display_name, p.avatar_path, r.created_at
  FROM public.group_join_requests r
  JOIN public.chat_groups cg ON cg.id = r.group_id
  JOIN public.profiles p ON p.id = r.requester_id
  WHERE r.group_id = g AND r.status = 'pending' AND cg.created_by = auth.uid()
    AND public.is_group_member(g, auth.uid())
  ORDER BY r.created_at ASC
$f$;

CREATE OR REPLACE FUNCTION public.get_group_pending_invites(g uuid)
 RETURNS TABLE(invite_id uuid, invitee_id uuid, invitee_name text, invitee_avatar text, inviter_id uuid, created_at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT i.id, i.invitee_id, p.display_name, p.avatar_path, i.inviter_id, i.created_at
  FROM public.group_invites i
  JOIN public.profiles p ON p.id = i.invitee_id
  JOIN public.chat_groups cg ON cg.id = i.group_id
  WHERE i.group_id = g AND i.status = 'pending'
    AND NOT EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = i.group_id AND gm.user_id = i.invitee_id)
    AND cg.created_by = auth.uid() AND public.is_group_member(g, auth.uid())
  ORDER BY i.created_at;
$f$;

CREATE OR REPLACE FUNCTION public.invite_group_members(g uuid, _members uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE me uuid := auth.uid(); m uuid; ids uuid[]; sent integer := 0;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  IF NOT public.is_group_member(g, me) THEN RAISE EXCEPTION 'このグループのメンバーではありません'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chat_groups WHERE id = g AND created_by = me) THEN
    RAISE EXCEPTION 'グループ作成者だけが招待できます';
  END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}'::uuid[]) INTO ids
  FROM unnest(coalesce(_members, '{}'::uuid[])) x
  WHERE x <> me
    AND NOT EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = g AND gm.user_id = x)
    AND NOT EXISTS (SELECT 1 FROM public.group_invites gi WHERE gi.group_id = g AND gi.invitee_id = x AND gi.status = 'pending');
  IF array_length(ids, 1) IS NULL THEN RETURN 0; END IF;
  IF (SELECT count(*) FROM public.group_members WHERE group_id = g)
     + (SELECT count(*) FROM public.group_invites WHERE group_id = g AND status = 'pending')
     + array_length(ids, 1) > 50 THEN RAISE EXCEPTION 'グループは50人までです'; END IF;
  IF (SELECT count(*) FROM public.group_invites WHERE inviter_id = me AND created_at > now() - interval '1 hour')
     + array_length(ids, 1) > 100 THEN RAISE EXCEPTION '招待を送りすぎです。少し待ってください'; END IF;
  FOREACH m IN ARRAY ids LOOP
    IF NOT public.are_friends(me, m) THEN RAISE EXCEPTION 'フレンドだけを招待できます'; END IF;
  END LOOP;
  INSERT INTO public.group_invites (group_id, inviter_id, invitee_id) SELECT g, me, x FROM unnest(ids) x ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS sent = ROW_COUNT;
  RETURN sent;
END; $f$;

CREATE OR REPLACE FUNCTION public.leave_group(g uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  DELETE FROM public.group_members WHERE group_id = g AND user_id = auth.uid();
  IF NOT FOUND THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.group_members WHERE group_id = g) THEN
    DELETE FROM public.chat_groups WHERE id = g;
  END IF;
END; $f$;

CREATE OR REPLACE FUNCTION public.guard_group_file_owner() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.image_path IS NOT NULL AND EXISTS (SELECT 1 FROM public.group_messages
       WHERE image_path = NEW.image_path AND sender_id <> NEW.sender_id) THEN
    RAISE EXCEPTION '不正なファイルです';
  END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS guard_group_file_owner ON public.group_messages;
CREATE TRIGGER guard_group_file_owner BEFORE INSERT ON public.group_messages FOR EACH ROW EXECUTE FUNCTION public.guard_group_file_owner();

CREATE OR REPLACE FUNCTION public.delete_account_data(_user uuid) RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE paths text[];
BEGIN
  SELECT array_agg(p) INTO paths FROM (
    SELECT image_path AS p FROM public.messages
      WHERE _user IN (sender_id, receiver_id) AND image_path IS NOT NULL
        AND (image_path LIKE _user::text || '/%' OR image_path LIKE '%/' || _user::text || '/%')
    UNION
    SELECT gm.image_path FROM public.group_messages gm
      WHERE gm.sender_id = _user AND gm.image_path IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.group_messages o WHERE o.image_path = gm.image_path AND o.sender_id <> _user)
  ) x;
  DELETE FROM public.message_reactions WHERE user_id = _user;
  DELETE FROM public.messages WHERE _user IN (sender_id, receiver_id);
  DELETE FROM public.scheduled_messages WHERE _user IN (sender_id, receiver_id);
  DELETE FROM public.group_messages WHERE sender_id = _user;
  DELETE FROM public.group_invites WHERE _user IN (inviter_id, invitee_id);
  DELETE FROM public.group_members WHERE user_id = _user;
  DELETE FROM public.chat_groups g WHERE NOT EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = g.id);
  DELETE FROM public.chat_pins WHERE user_id = _user OR (kind = 'friend' AND target_id = _user);
  DELETE FROM public.friend_mutes WHERE _user IN (user_id, friend_id);
  DELETE FROM public.friend_requests WHERE _user IN (sender_id, receiver_id);
  DELETE FROM public.friend_request_attempts WHERE user_id = _user;
  DELETE FROM public.blocks WHERE _user IN (blocker_id, blocked_id);
  DELETE FROM public.call_invites WHERE user_id = _user;
  DELETE FROM public.call_pass_attempts WHERE user_id = _user;
  DELETE FROM public.call_passes WHERE user_id = _user;
  DELETE FROM public.calls WHERE host_id = _user;
  DELETE FROM public.notification_settings WHERE user_id = _user;
  DELETE FROM public.push_subscriptions WHERE user_id = _user;
  DELETE FROM public.user_activity WHERE user_id = _user;
  RETURN COALESCE(paths, ARRAY[]::text[]);
END; $f$;
REVOKE EXECUTE ON FUNCTION public.delete_account_data(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_account_data(uuid) TO service_role;