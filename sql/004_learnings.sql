-- Nova AI — نظام التعلم الذاتي والتصحيحات التلقائية (004_learnings.sql)
-- يحفظ التصحيحات والمعارف المستفادة من تفاعل المستخدمين تلقائياً.

CREATE TABLE IF NOT EXISTS ai_learnings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  trigger_query text NOT NULL,
  learned_fact  text NOT NULL,
  category      text NOT NULL DEFAULT 'general',
  created_at    timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS learnings_created_idx ON ai_learnings (created_at DESC);
