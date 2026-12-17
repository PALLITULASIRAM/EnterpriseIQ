/*
# Add token usage and cost estimates to chat messages

1. Modified Tables
- `chat_messages`
  - `tokens_in` int null — estimated prompt tokens (question + retrieved context)
  - `tokens_out` int null — estimated completion tokens (answer text)
  - `est_cost_usd` numeric(10,6) null — estimated API cost in USD at configured per-token prices

2. Security
- No policy changes; existing owner-scoped policies and table-level grants cover the new columns.

3. Notes
- The platform runs local models, so these are ESTIMATES via the chars/4 token proxy, priced at
  a reference rate ($0.15/1M input, $0.60/1M output, GPT-4o-mini class). Useful for capacity
  planning and cost projection if swapped to hosted LLMs.
*/

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS tokens_in int,
  ADD COLUMN IF NOT EXISTS tokens_out int,
  ADD COLUMN IF NOT EXISTS est_cost_usd numeric(10,6);