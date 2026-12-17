/*
# Add agent telemetry to chat messages

1. Modified Tables
- `chat_messages`
  - `duration_ms` int null — total wall-clock time of the agent pipeline for this answer
  - `status` text not null default 'success' — 'success' | 'error'; recorded so analytics can show system success rate
  - `agent_timings` jsonb not null default '[]' — array of {agent, ms} measured per agent phase

2. Security
- No policy changes: existing owner-scoped SELECT/INSERT policies already cover the new columns.
- New columns are granted to authenticated via the existing table-level INSERT/SELECT grants.

3. Notes
- Columns are nullable/defaulted so existing rows remain valid.
*/

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS duration_ms int,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'success',
  ADD COLUMN IF NOT EXISTS agent_timings jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chat_messages_status_check'
  ) THEN
    ALTER TABLE public.chat_messages
      ADD CONSTRAINT chat_messages_status_check CHECK (status IN ('success','error'));
  END IF;
END $$;