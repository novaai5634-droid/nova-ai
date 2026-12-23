-- =====================================================================
-- Nova AI — 005_fixes.sql
-- إصلاحات أمنية/أداء. نفّذها مرة واحدة في Neon SQL Editor.
-- آمنة للتكرار (idempotent): تقدر تعاود تنفيذها بلا مشاكل.
-- =====================================================================

-- 1) ai_learnings: كان ON DELETE SET NULL ← التصحيحات تبقى يتيمة وتتسرّب
--    لسياق مستخدمين آخرين. الصح: CASCADE.
DO $$
DECLARE c record;
BEGIN
  IF to_regclass('public.ai_learnings') IS NULL THEN
    RAISE NOTICE 'ai_learnings ماكانش — نفّذ 004_learnings.sql الأول';
    RETURN;
  END IF;

  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.ai_learnings'::regclass AND contype = 'f'
  LOOP
    EXECUTE format('ALTER TABLE public.ai_learnings DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE ai_learnings
  ADD CONSTRAINT ai_learnings_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

-- 2) الفهرس القديم كان على created_at برك، والاستعلامات كتفلتر بـ user_id = ...
DROP INDEX IF EXISTS learnings_created_idx;

-- الفهرس الحقيقي المستعمل: ذاكرة حساب واحد مرتّبة بالتاريخ
CREATE INDEX IF NOT EXISTS learnings_user_created_idx
  ON ai_learnings (user_id, created_at DESC);

-- حقول "عامة" (user_id IS NULL) تُفهرس بفهرس جزئي فقط
CREATE INDEX IF NOT EXISTS learnings_global_idx
  ON ai_learnings (created_at DESC)
  WHERE user_id IS NULL;

-- 3) الثيم الافتراضي: الواجهة داكنة افتراضياً، والقاعدة كانت 'light'
ALTER TABLE users ALTER COLUMN theme SET DEFAULT 'dark';

-- 4) تسريع استرجاع محادثات نفس المتصفح/الحساب
CREATE INDEX IF NOT EXISTS conversations_client_updated_idx
  ON conversations (client_id, updated_at DESC);

-- 5) تنظيف الجلسات المنتهية (الاستعلام: WHERE expires_at < now())
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

-- 6) تحقق نهائي
SELECT
  (SELECT count(*) FROM ai_learnings)                        AS learnings_rows,
  (SELECT count(*) FROM ai_learnings WHERE user_id IS NULL)  AS orphan_rows,
  (SELECT column_default FROM information_schema.columns
     WHERE table_name = 'users' AND column_name = 'theme')   AS theme_default;
