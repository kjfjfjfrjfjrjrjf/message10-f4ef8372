-- Adds account-wide notification privacy and quiet-hours preferences.
-- Deliberately not applied to any database by this change.
ALTER TABLE public.notification_settings
  ADD COLUMN IF NOT EXISTS hide_content boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quiet_hours_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quiet_hours_start text NOT NULL DEFAULT '22:00',
  ADD COLUMN IF NOT EXISTS quiet_hours_end text NOT NULL DEFAULT '07:00',
  ADD COLUMN IF NOT EXISTS quiet_hours_days integer[] NOT NULL DEFAULT ARRAY[0, 1, 2, 3, 4, 5, 6],
  ADD COLUMN IF NOT EXISTS quiet_hours_timezone text NOT NULL DEFAULT 'UTC';
