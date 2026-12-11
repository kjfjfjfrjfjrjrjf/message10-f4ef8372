-- Security hardening for private membership, calls, friendships, roles and invites.
-- This is additive: published migrations are not rewritten.

-- A client may ask only about its own membership and relationships. Internal
-- SECURITY DEFINER functions continue to call these helpers with auth.uid().
CREATE OR REPLACE FUNCTION public.is_group_member(g uuid, u uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND u = auth.uid()
    AND EXISTS (SELECT 1 FROM public.group_members WHERE group_id = g AND user_id = u)
$$;

CREATE OR REPLACE FUNCTION public.shares_group(a uuid, b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND a = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.group_members x
      JOIN public.group_members y ON x.group_id = y.group_id
      WHERE x.user_id = a AND y.user_id = b
    )
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND _user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

REVOKE SELECT ON public.user_roles FROM authenticated;

-- A friend request can only be accepted by its receiver. Also prevent a client
-- from rewriting sender/receiver while it is responding to a request.
CREATE OR REPLACE FUNCTION public.guard_friend_request_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
     OR NEW.receiver_id IS DISTINCT FROM OLD.receiver_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION '申請者と相手は変更できません';
  END IF;
  IF auth.uid() IS DISTINCT FROM OLD.receiver_id OR OLD.status <> 'pending'
     OR NEW.status NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION '受信者だけが保留中の申請に回答できます';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_friend_request_update ON public.friend_requests;
CREATE TRIGGER guard_friend_request_update BEFORE UPDATE ON public.friend_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_friend_request_update();

-- Sending a request must never silently create an accepted friendship. The
-- recipient must explicitly respond through the receiver-only UPDATE path.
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
  IF target = me THEN RAISE EXCEPTION '自分のコードです'; END IF;
  INSERT INTO public.friend_request_attempts (user_id, success) VALUES (me, true);
  SELECT * INTO existing FROM public.friend_requests
    WHERE (sender_id = me AND receiver_id = target) OR (sender_id = target AND receiver_id = me);
  IF FOUND THEN
    IF existing.status = 'accepted' THEN RAISE EXCEPTION 'すでにフレンドです'; END IF;
    IF existing.status = 'pending' THEN RAISE EXCEPTION '相手の回答を待っています'; END IF;
    DELETE FROM public.friend_requests WHERE id = existing.id;
  END IF;
  INSERT INTO public.friend_requests (sender_id, receiver_id) VALUES (me, target);
  RETURN 'sent';
END;
$$;

-- The group-roster request path must follow the same explicit-approval rule.
CREATE OR REPLACE FUNCTION public.send_friend_request_to_member(target uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); existing record;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  IF target = me THEN RAISE EXCEPTION '自分には送れません'; END IF;
  IF NOT public.shares_group(me, target) OR public.is_blocked(me, target) THEN RAISE EXCEPTION '同じグループのメンバーにだけ送れます'; END IF;
  SELECT * INTO existing FROM public.friend_requests
    WHERE (sender_id = me AND receiver_id = target) OR (sender_id = target AND receiver_id = me);
  IF FOUND THEN
    IF existing.status = 'accepted' THEN RAISE EXCEPTION 'すでにフレンドです'; END IF;
    IF existing.status = 'pending' THEN RAISE EXCEPTION '相手の回答を待っています'; END IF;
    DELETE FROM public.friend_requests WHERE id = existing.id;
  END IF;
  INSERT INTO public.friend_requests (sender_id, receiver_id) VALUES (me, target);
  RETURN 'sent';
END;
$$;

-- A rejected/left invite is not a call grant. Reopening a rejected invite is
-- forbidden, so former invitees cannot recover access by changing its status.
CREATE OR REPLACE FUNCTION public.guard_call_invite_update() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.call_id IS DISTINCT FROM OLD.call_id OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION '招待の内容は変更できません';
  END IF;
  IF auth.uid() IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION '招待された本人だけが回答できます'; END IF;
  IF (OLD.status = 'ringing' AND NEW.status NOT IN ('ringing','joined','rejected'))
     OR (OLD.status = 'joined' AND NEW.status NOT IN ('joined','left'))
     OR OLD.status IN ('rejected','left') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION '招待の状態遷移が不正です';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_call_invite_update ON public.call_invites;
CREATE TRIGGER guard_call_invite_update BEFORE UPDATE ON public.call_invites
  FOR EACH ROW EXECUTE FUNCTION public.guard_call_invite_update();

DROP POLICY IF EXISTS "host or invited reads" ON public.calls;
CREATE POLICY "host or active invite reads" ON public.calls FOR SELECT TO authenticated
  USING (host_id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.call_invites i
    WHERE i.call_id = calls.id AND i.user_id = auth.uid()
      AND i.status IN ('ringing','joined','left')
  ));
DROP POLICY IF EXISTS "invitee or host reads" ON public.call_invites;
CREATE POLICY "active invitee or host reads" ON public.call_invites FOR SELECT TO authenticated
  USING ((user_id = auth.uid() AND status IN ('ringing','joined','left')) OR public.is_call_host(call_id));
DROP POLICY IF EXISTS "invitee responds" ON public.call_invites;
CREATE POLICY "invitee responds active" ON public.call_invites FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND status IN ('ringing','joined'))
  WITH CHECK (user_id = auth.uid());

-- group_invites may be absent on deployments where 0008 was intentionally not
-- applied; define it here so the secure path is deployable in one migration.
CREATE TABLE IF NOT EXISTS public.group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);
CREATE INDEX IF NOT EXISTS group_invites_group_status_created ON public.group_invites (group_id, status, created_at);
CREATE INDEX IF NOT EXISTS group_invites_invitee_status_created ON public.group_invites (invitee_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS group_invites_one_pending_per_invitee
  ON public.group_invites (group_id, invitee_id) WHERE status = 'pending';
REVOKE ALL ON public.group_invites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.group_invites TO authenticated;
ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "group invite participants read" ON public.group_invites;
CREATE POLICY "invitee or creator reads active invites" ON public.group_invites FOR SELECT TO authenticated
  USING ((invitee_id = auth.uid() AND status = 'pending') OR EXISTS (
    SELECT 1 FROM public.chat_groups cg WHERE cg.id = group_invites.group_id AND cg.created_by = auth.uid()
  ));

-- Only the creator can create/cancel/view the group's pending invitations.
CREATE OR REPLACE FUNCTION public.add_group_members(g uuid, _members uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); ids uuid[]; added integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  PERFORM 1 FROM public.chat_groups WHERE id = g AND created_by = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'グループ作成者だけがメンバーを管理できます'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO ids
  FROM unnest(coalesce(_members, ARRAY[]::uuid[])) x
  WHERE x IS NOT NULL AND x <> me
    AND public.are_friends(me, x)
    AND NOT EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = g AND gm.user_id = x);
  IF cardinality(ids) = 0 THEN RETURN 0; END IF;
  IF (SELECT count(*) FROM public.group_members WHERE group_id = g) + cardinality(ids) > 50 THEN
    RAISE EXCEPTION 'グループは50人までです';
  END IF;
  INSERT INTO public.group_members (group_id, user_id, added_by)
    SELECT g, x, me FROM unnest(ids) x ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;

CREATE OR REPLACE FUNCTION public.invite_group_members(g uuid, _members uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); m uuid; ids uuid[]; added integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  PERFORM 1 FROM public.chat_groups WHERE id = g AND created_by = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'グループ作成者だけがメンバーを招待できます'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO ids FROM unnest(coalesce(_members, ARRAY[]::uuid[])) x
    WHERE x IS NOT NULL AND x <> me AND public.are_friends(me, x)
      AND NOT EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = g AND gm.user_id = x)
      AND NOT EXISTS (SELECT 1 FROM public.group_invites gi WHERE gi.group_id = g AND gi.invitee_id = x AND gi.status = 'pending');
  IF cardinality(ids) = 0 THEN RETURN 0; END IF;
  IF (SELECT count(*) FROM public.group_members WHERE group_id = g) +
     (SELECT count(*) FROM public.group_invites WHERE group_id = g AND status = 'pending') + cardinality(ids) > 50 THEN
    RAISE EXCEPTION 'グループは50人までです';
  END IF;
  INSERT INTO public.group_invites (group_id, invitee_id, inviter_id)
    SELECT g, x, me FROM unnest(ids) x ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_group_pending_invites(g uuid)
RETURNS TABLE (invite_id uuid, invitee_id uuid, invitee_name text, invitee_avatar text,
               inviter_id uuid, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT gi.id, gi.invitee_id, p.display_name, p.avatar_path, gi.inviter_id, gi.created_at
  FROM public.group_invites gi
  JOIN public.chat_groups cg ON cg.id = gi.group_id
  JOIN public.profiles p ON p.id = gi.invitee_id
  WHERE gi.group_id = g AND gi.status = 'pending' AND cg.created_by = auth.uid()
  ORDER BY gi.created_at ASC
$$;

REVOKE ALL ON FUNCTION public.invite_group_members(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.invite_group_members(uuid, uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.get_group_pending_invites(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_group_pending_invites(uuid) TO authenticated;

-- Push endpoints are browser-controlled input. Accept only known Web Push
-- service hosts, preventing arbitrary server-side outbound requests.
CREATE OR REPLACE FUNCTION public.save_push_subscription(_endpoint text, _p256dh text, _auth text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE endpoint_host text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  BEGIN endpoint_host := lower((regexp_match(_endpoint, '^https://([^/]+)'))[1]); EXCEPTION WHEN others THEN endpoint_host := ''; END;
  IF _endpoint !~ '^https://[^/]+/' OR endpoint_host !~ '(^|\.)((googleapis\.com)|(mozilla\.com)|(mozilla\.org)|(windows\.com)|(push\.apple\.com))$'
     OR length(_endpoint) > 1000 OR length(_p256dh) > 200 OR length(_auth) > 100 THEN
    RAISE EXCEPTION '不正な通知設定です';
  END IF;
  DELETE FROM public.push_subscriptions WHERE endpoint = _endpoint;
  IF (SELECT count(*) FROM public.push_subscriptions WHERE user_id = auth.uid()) >= 10 THEN
    DELETE FROM public.push_subscriptions WHERE id IN (SELECT id FROM public.push_subscriptions WHERE user_id = auth.uid() ORDER BY created_at LIMIT 1);
  END IF;
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (auth.uid(), _endpoint, _p256dh, _auth);
END;
$$;
