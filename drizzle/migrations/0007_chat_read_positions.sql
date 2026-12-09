-- Per-user durable chat read position for cross-device unread synchronization.
-- This migration is intentionally not applied to any database by this change.
CREATE TABLE public.chat_read_positions (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_type text NOT NULL CHECK (conversation_type IN ('friend', 'group')),
  conversation_id uuid NOT NULL,
  last_read_message_id uuid,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, conversation_type, conversation_id)
);

ALTER TABLE public.chat_read_positions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.chat_read_positions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.chat_read_positions TO authenticated;

CREATE POLICY "users read own chat read positions"
  ON public.chat_read_positions FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "users insert own chat read positions"
  ON public.chat_read_positions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "users update own chat read positions"
  ON public.chat_read_positions FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
