ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'admin',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE public.transactions
SET source = 'admin'
WHERE source IS NULL;

UPDATE public.transactions
SET source = 'demo'
WHERE id LIKE 'seed-%' AND source = 'admin';

ALTER TABLE public.transactions
  ALTER COLUMN source SET DEFAULT 'admin',
  ALTER COLUMN source SET NOT NULL;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS transaction_id TEXT,
  ADD COLUMN IF NOT EXISTS event_type TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
