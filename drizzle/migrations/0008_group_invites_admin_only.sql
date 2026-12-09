-- Creator-only group invites. This migration is intentionally not applied by this change.
-- The generated Supabase types are the compatibility contract for group_invites and the
-- invite RPC result shapes; no assumptions are made about an undocumented older SQL file.

CREATE TABLE IF NOT EXISTS public.group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.chat_groups(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);

-- Add compatibility columns if a pre-existing deployment created only part of this table.
ALTER TABLE public.group_invites ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.group_invites ADD COLUMN IF NOT EXISTS group_id uuid;
ALTER TABLE public.group_invites ADD COLUMN IF NOT EXISTS invitee_id uuid;
ALTER TABLE public.group_invites ADD COLUMN IF NOT EXISTS inviter_id uuid;
ALTER TABLE public.group_invites ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending';
ALTER TABLE public.group_invites ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
ALTER TABLE public.group_invites ADD COLUMN IF NOT EXISTS responded_at timestamptz;

CREATE INDEX IF NOT EXISTS group_invites_group_status_created
  ON public.group_invites (group_id, status, created_at);
CREATE INDEX IF NOT EXISTS group_invites_invitee_status_created
  ON public.group_invites (invitee_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS group_invites_one_pending_per_invitee
  ON public.group_invites (group_id, invitee_id) WHERE status = 'pending';

GRANT SELECT ON public.group_invites TO authenticated;
GRANT ALL ON public.group_invites TO service_role;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.group_invites FROM PUBLIC, anon, authenticated;
ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "group invite participants read" ON public.group_invites;
CREATE POLICY "group invite participants read" ON public.group_invites
  FOR SELECT TO authenticated
  USING (
    invitee_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.chat_groups cg
      WHERE cg.id = group_invites.group_id AND cg.created_by = auth.uid()
    )
  );

-- Existing direct-add RPCs must also be creator-only; this closes the older member-level
-- path even for clients that have not moved to invite_group_members yet.
CREATE OR REPLACE FUNCTION public.add_group_members(g uuid, _members uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  m uuid;
  ids uuid[];
  added integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  PERFORM 1 FROM public.chat_groups WHERE id = g AND created_by = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'グループ作成者だけがメンバーを管理できます'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(coalesce(_members, ARRAY[]::uuid[])) AS requested(user_id)
             WHERE requested.user_id IS NULL OR requested.user_id = me) THEN
    RAISE EXCEPTION '自分自身は追加できません';
  END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO ids
  FROM unnest(coalesce(_members, ARRAY[]::uuid[])) AS requested(x)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.group_members gm WHERE gm.group_id = g AND gm.user_id = requested.x
  );
  IF cardinality(ids) = 0 THEN RETURN 0; END IF;
  IF (SELECT count(*) FROM public.group_members WHERE group_id = g) + cardinality(ids) > 50 THEN
    RAISE EXCEPTION 'グループは50人までです';
  END IF;
  FOREACH m IN ARRAY ids LOOP
    IF NOT public.are_friends(me, m) THEN RAISE EXCEPTION 'フレンドだけを追加できます'; END IF;
  END LOOP;
  INSERT INTO public.group_members (group_id, user_id, added_by)
    SELECT g, x, me FROM unnest(ids) AS selected(x)
    ON CONFLICT (group_id, user_id) DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;

CREATE OR REPLACE FUNCTION public.invite_group_members(g uuid, _members uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  m uuid;
  ids uuid[];
  member_count integer;
  pending_count integer;
  added integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  PERFORM 1 FROM public.chat_groups WHERE id = g AND created_by = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'グループ作成者だけがメンバーを招待できます'; END IF;
  IF cardinality(coalesce(_members, ARRAY[]::uuid[])) = 0 THEN
    RAISE EXCEPTION '招待するフレンドを選んでください';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(_members) AS requested(user_id)
             WHERE requested.user_id IS NULL OR requested.user_id = me) THEN
    RAISE EXCEPTION '自分自身は招待できません';
  END IF;

  -- Validate every requested distinct target (including already-present targets), then
  -- remove current members and pending invites so duplicates are harmless/no-op.
  FOR m IN SELECT DISTINCT target.user_id FROM unnest(_members) AS target(user_id) LOOP
    IF NOT public.are_friends(me, m) THEN RAISE EXCEPTION 'フレンドだけを招待できます'; END IF;
  END LOOP;
  SELECT coalesce(array_agg(target.user_id ORDER BY target.user_id), '{}') INTO ids
  FROM (SELECT DISTINCT requested.user_id FROM unnest(_members) AS requested(user_id)) AS target
  WHERE NOT EXISTS (
    SELECT 1 FROM public.group_members gm WHERE gm.group_id = g AND gm.user_id = target.user_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.group_invites gi
    WHERE gi.group_id = g AND gi.invitee_id = target.user_id AND gi.status = 'pending'
  );
  IF cardinality(ids) = 0 THEN RETURN 0; END IF;

  SELECT count(*) INTO member_count FROM public.group_members WHERE group_id = g;
  SELECT count(*) INTO pending_count FROM public.group_invites WHERE group_id = g AND status = 'pending';
  IF member_count + pending_count + cardinality(ids) > 50 THEN
    RAISE EXCEPTION 'グループは50人までです';
  END IF;
  INSERT INTO public.group_invites (group_id, invitee_id, inviter_id)
    SELECT g, target.user_id, me FROM unnest(ids) AS target(user_id)
    ON CONFLICT (group_id, invitee_id) WHERE status = 'pending' DO NOTHING;
  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_group_pending_invites(g uuid)
RETURNS TABLE (
  invite_id uuid,
  invitee_id uuid,
  invitee_name text,
  invitee_avatar text,
  inviter_id uuid,
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT gi.id, gi.invitee_id, p.display_name, p.avatar_path, gi.inviter_id, gi.created_at
  FROM public.group_invites gi
  JOIN public.chat_groups cg ON cg.id = gi.group_id
  JOIN public.profiles p ON p.id = gi.invitee_id
  WHERE gi.group_id = g AND gi.status = 'pending' AND cg.created_by = auth.uid()
  ORDER BY gi.created_at ASC
$$;

CREATE OR REPLACE FUNCTION public.get_my_group_invites()
RETURNS TABLE (
  invite_id uuid,
  group_id uuid,
  group_name text,
  inviter_id uuid,
  inviter_name text,
  inviter_avatar text,
  member_count bigint,
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT gi.id, gi.group_id, cg.name, gi.inviter_id, p.display_name, p.avatar_path,
         (SELECT count(*) FROM public.group_members gm WHERE gm.group_id = gi.group_id), gi.created_at
  FROM public.group_invites gi
  JOIN public.chat_groups cg ON cg.id = gi.group_id
  JOIN public.profiles p ON p.id = gi.inviter_id
  WHERE gi.invitee_id = auth.uid() AND gi.status = 'pending'
  ORDER BY gi.created_at ASC
$$;

CREATE OR REPLACE FUNCTION public.cancel_group_invite(_invite uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  UPDATE public.group_invites gi
  SET status = 'cancelled', responded_at = now()
  FROM public.chat_groups cg
  WHERE gi.id = _invite AND gi.group_id = cg.id
    AND gi.status = 'pending' AND cg.created_by = me;
  IF NOT FOUND THEN RAISE EXCEPTION 'この招待を取り消せません'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_group_invite(_invite uuid, _accept boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  invite_row public.group_invites%ROWTYPE;
  current_members integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'ログインが必要です'; END IF;
  SELECT gi.* INTO invite_row
  FROM public.group_invites gi
  WHERE gi.id = _invite AND gi.invitee_id = me AND gi.status = 'pending'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'この招待には回答できません'; END IF;

  IF _accept THEN
    PERFORM 1 FROM public.chat_groups WHERE id = invite_row.group_id FOR UPDATE;
    SELECT count(*) INTO current_members FROM public.group_members WHERE group_id = invite_row.group_id;
    IF current_members >= 50 AND NOT EXISTS (
      SELECT 1 FROM public.group_members gm WHERE gm.group_id = invite_row.group_id AND gm.user_id = me
    ) THEN
      RAISE EXCEPTION 'グループは50人までです';
    END IF;
    INSERT INTO public.group_members (group_id, user_id, added_by)
      VALUES (invite_row.group_id, me, invite_row.inviter_id)
      ON CONFLICT (group_id, user_id) DO NOTHING;
    UPDATE public.group_invites SET status = 'accepted', responded_at = now() WHERE id = _invite;
    RETURN invite_row.group_id::text;
  END IF;

  UPDATE public.group_invites SET status = 'rejected', responded_at = now() WHERE id = _invite;
  IF EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = invite_row.group_id AND gm.user_id = me) THEN
    RETURN invite_row.group_id::text;
  END IF;
  RETURN NULL;
END;
$$;

-- Every RPC has a fixed trusted search_path and is callable only by authenticated users.
REVOKE ALL ON FUNCTION public.add_group_members(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.invite_group_members(uuid, uuid[]) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_group_pending_invites(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_my_group_invites() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.cancel_group_invite(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.respond_group_invite(uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_group_members(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_group_members(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_group_pending_invites(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_group_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_group_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_group_invite(uuid, boolean) TO authenticated;

-- Realtime is used by the existing invite prompt and GroupChat pending-invite refresh.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_invites'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.group_invites;
  END IF;
END;
$$;
