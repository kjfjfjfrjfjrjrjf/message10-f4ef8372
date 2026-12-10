-- Per-device push delivery state: one row per saved subscription, instead of
-- encoding a device ID and a counter inside the push_sent key.
CREATE TABLE public.push_device_status (
  subscription_id uuid PRIMARY KEY REFERENCES public.push_subscriptions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  consecutive_failures integer NOT NULL DEFAULT 0,
  last_error_status integer,
  last_error_at timestamptz,
  last_success_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_device_status_user ON public.push_device_status (user_id);
GRANT SELECT ON public.push_device_status TO authenticated;
GRANT ALL ON public.push_device_status TO service_role;
ALTER TABLE public.push_device_status ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own device status read" ON public.push_device_status FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Counts one failure atomically, so two sends at the same time cannot lose a count.
CREATE OR REPLACE FUNCTION public.record_push_failure(_subscription_id uuid, _user_id uuid, _error_status integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  INSERT INTO public.push_device_status AS s
    (subscription_id, user_id, consecutive_failures, last_error_status, last_error_at, updated_at)
  VALUES (_subscription_id, _user_id, 1, _error_status, now(), now())
  ON CONFLICT (subscription_id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    consecutive_failures = s.consecutive_failures + 1,
    last_error_status = EXCLUDED.last_error_status,
    last_error_at = now(),
    updated_at = now()
  RETURNING consecutive_failures INTO n;
  RETURN n;
END; $$;
REVOKE EXECUTE ON FUNCTION public.record_push_failure(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_push_failure(uuid, uuid, integer) TO service_role;

-- Clears the failure count and remembers the successful delivery.
CREATE OR REPLACE FUNCTION public.record_push_success(_subscription_id uuid, _user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.push_device_status AS s
    (subscription_id, user_id, consecutive_failures, last_error_status, last_error_at, last_success_at, updated_at)
  VALUES (_subscription_id, _user_id, 0, NULL, NULL, now(), now())
  ON CONFLICT (subscription_id) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    consecutive_failures = 0,
    last_error_status = NULL,
    last_error_at = NULL,
    last_success_at = now(),
    updated_at = now();
END; $$;
REVOKE EXECUTE ON FUNCTION public.record_push_success(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_push_success(uuid, uuid) TO service_role;
