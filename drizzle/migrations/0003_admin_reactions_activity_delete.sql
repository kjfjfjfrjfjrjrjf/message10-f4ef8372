CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE TABLE public.admin_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  entry_code text NOT NULL,
  change_salt text NOT NULL,
  change_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.admin_settings TO service_role;
ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.admin_settings (entry_code, change_salt, change_hash)
VALUES ('20140922', '742efd30e64386f14713820427066fc5', '751bd81bf9d6955f7eebebb4d7f3aea86614b5641963213f179cb276db4d4c01');

CREATE TABLE public.message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid REFERENCES public.messages(id) ON DELETE CASCADE,
  group_message_id uuid REFERENCES public.group_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  emoji text NOT NULL CHECK (emoji IN ('👍','❤️','😂','😮','😢','🙏')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((message_id IS NULL) <> (group_message_id IS NULL)),
  UNIQUE (message_id, user_id, emoji),
  UNIQUE (group_message_id, user_id, emoji)
);
CREATE INDEX message_reactions_group_message_idx ON public.message_reactions (group_message_id);
CREATE INDEX message_reactions_user_idx ON public.message_reactions (user_id);
GRANT SELECT, INSERT, DELETE ON public.message_reactions TO authenticated;
GRANT ALL ON public.message_reactions TO service_role;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "see reactions in my chats" ON public.message_reactions FOR SELECT TO authenticated
  USING (
    (message_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND auth.uid() IN (m.sender_id, m.receiver_id)))
    OR (group_message_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.group_messages g WHERE g.id = group_message_id AND public.is_group_member(g.group_id, auth.uid())))
  );
CREATE POLICY "react in my chats" ON public.message_reactions FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid() AND (
      (message_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND m.deleted_at IS NULL AND auth.uid() IN (m.sender_id, m.receiver_id)))
      OR (group_message_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.group_messages g WHERE g.id = group_message_id AND g.deleted_at IS NULL AND public.is_group_member(g.group_id, auth.uid())))
    )
  );
CREATE POLICY "remove own reactions" ON public.message_reactions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

CREATE TABLE public.chat_pins (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL CHECK (kind IN ('friend','group')),
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, target_id)
);
GRANT SELECT, INSERT, DELETE ON public.chat_pins TO authenticated;
GRANT ALL ON public.chat_pins TO service_role;
ALTER TABLE public.chat_pins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own pins read" ON public.chat_pins FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own pins add" ON public.chat_pins FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own pins remove" ON public.chat_pins FOR DELETE TO authenticated USING (user_id = auth.uid());
ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;

CREATE TABLE public.user_activity (
  user_id uuid PRIMARY KEY,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.user_activity TO service_role;
ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.touch_last_seen()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  INSERT INTO public.user_activity (user_id, last_seen_at)
  SELECT auth.uid(), now() WHERE auth.uid() IS NOT NULL
  ON CONFLICT (user_id) DO UPDATE SET last_seen_at = now()
    WHERE public.user_activity.last_seen_at < now() - interval '30 seconds'
$$;
REVOKE ALL ON FUNCTION public.touch_last_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_last_seen() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_friends_last_sign_in()
RETURNS TABLE (friend_id uuid, last_sign_in_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT u.id, GREATEST(u.last_sign_in_at, a.last_seen_at)
  FROM public.friend_requests fr
  JOIN auth.users u
    ON u.id = CASE WHEN fr.sender_id = auth.uid() THEN fr.receiver_id ELSE fr.sender_id END
  LEFT JOIN public.user_activity a ON a.user_id = u.id
  WHERE fr.status = 'accepted'
    AND auth.uid() IN (fr.sender_id, fr.receiver_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id = auth.uid() AND b.blocked_id = u.id)
         OR (b.blocker_id = u.id AND b.blocked_id = auth.uid())
    )
$$;
REVOKE ALL ON FUNCTION public.get_friends_last_sign_in() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_friends_last_sign_in() TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_account_data(_user uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE paths text[];
BEGIN
  SELECT array_agg(p) INTO paths FROM (
    SELECT image_path AS p FROM public.messages WHERE _user IN (sender_id, receiver_id) AND image_path IS NOT NULL
    UNION SELECT image_path FROM public.group_messages WHERE sender_id = _user AND image_path IS NOT NULL
  ) x;
  DELETE FROM public.message_reactions WHERE user_id = _user;
  DELETE FROM public.messages WHERE _user IN (sender_id, receiver_id);
  DELETE FROM public.scheduled_messages WHERE _user IN (sender_id, receiver_id);
  DELETE FROM public.group_messages WHERE sender_id = _user;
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
END; $$;
REVOKE EXECUTE ON FUNCTION public.delete_account_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_account_data(uuid) TO service_role;