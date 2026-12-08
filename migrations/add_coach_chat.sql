-- Coach chat (/ai-coach). Mirrors ensureCoachChatTables() in server/routes/coach-chat.ts (idempotent; safe to run by hand).

CREATE TABLE IF NOT EXISTS coach_threads (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT 'New chat',
  monthly_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS coach_threads_user_updated_idx ON coach_threads (user_id, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS coach_threads_monthly_uq ON coach_threads (user_id, monthly_key) WHERE monthly_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS coach_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id   UUID NOT NULL REFERENCES coach_threads(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content     TEXT NOT NULL,
  recipe_slug TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS coach_messages_thread_idx ON coach_messages (thread_id, created_at);
CREATE TABLE IF NOT EXISTS coach_recipes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     VARCHAR REFERENCES users(id) ON DELETE CASCADE,
  slug        TEXT,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  prompt      TEXT NOT NULL,
  cadence     TEXT NOT NULL DEFAULT 'one_time' CHECK (cadence IN ('one_time','monthly')),
  sort_order  INTEGER NOT NULL DEFAULT 100,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS coach_recipes_slug_uq ON coach_recipes (slug) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS coach_recipes_user_idx ON coach_recipes (user_id);
CREATE TABLE IF NOT EXISTS coach_recipe_optins (
  user_id   VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id UUID NOT NULL REFERENCES coach_recipes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, recipe_id)
);
