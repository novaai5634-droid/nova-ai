-- Nova AI — ربط الحسابات (Google / Facebook / GitHub)
-- نفّذها مرة واحدة في Neon SQL Editor بعد 002_auth.sql

-- الحسابات المسجلة عبر مزوّد خارجي ما عندهاش كلمة مرور
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE IF NOT EXISTS accounts (
  user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider            text NOT NULL,
  provider_account_id text NOT NULL,
  created_at          timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_account_id)
);

CREATE INDEX IF NOT EXISTS accounts_user_idx ON accounts (user_id);
