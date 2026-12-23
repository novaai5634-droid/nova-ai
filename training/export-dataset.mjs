#!/usr/bin/env node
/**
 * export-dataset.mjs — يصدّر بيانات تدريب حقيقية من قاعدة Neon.
 *
 * المصادر:
 *  1) ai_learnings  : التصحيحات اللي كتبها المستخدمون (سؤال → تصحيح)
 *  2) messages      : أزواج (سؤال المستخدم → جواب المساعد اللي خذا 👍) إذا كان meta فيه rating
 *
 * المخرج: data/train.jsonl بصيغة OpenAI/TRL chat:
 *   {"messages":[{"role":"system",...},{"role":"user",...},{"role":"assistant",...}]}
 *
 * التشغيل:
 *   DATABASE_URL="postgresql://..." node export-dataset.mjs
 *   node export-dataset.mjs --min-quality 1 --out data/train.jsonl
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
let pg;
try {
  pg = (await import("pg")).default;
} catch {
  console.error("✖ الحزمة pg ماكايناش. شغّل هاد السكريبت من جذر مشروع Nova AI (فيه pg)، ولا: npm i pg");
  process.exit(1);
}

const args = process.argv.slice(2);
const getArg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};

const OUT = getArg("out", "data/train.jsonl");
const SYSTEM = `أنت Nova AI، مساعد ذكي دقيق. تجاوب بنفس لغة المستخدم (عربية، دارجة، أو إنجليزية).
قواعد صارمة: لا تخترع مصادر أو أرقاماً، وإذا ما كنتش متأكد قل «ما عنديش معلومة مؤكدة»،
وقدّم الجواب المباشر أولاً ثم الشرح، واستعمل خطوات واضحة فالمسائل.`;

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("✖ خاصك DATABASE_URL (Neon → Connection string)");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url, ssl: url.includes("localhost") ? false : { rejectUnauthorized: false } });
await client.connect();

const rows = [];

// --- 1) التصحيحات -------------------------------------------------------
const hasLearnings = await client.query("SELECT to_regclass('public.ai_learnings') AS t");
if (hasLearnings.rows[0].t) {
  const { rows: l } = await client.query(
    `SELECT trigger_query, learned_fact, category
       FROM ai_learnings
      WHERE user_id IS NOT NULL
        AND length(trim(trigger_query)) > 3
        AND length(trim(learned_fact)) > 3
      ORDER BY created_at DESC
      LIMIT 5000`,
  );
  for (const r of l) {
    rows.push({
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: r.trigger_query.trim() },
        { role: "assistant", content: r.learned_fact.trim() },
      ],
      metadata: { source: "learning", category: r.category },
    });
  }
  console.log(`• تصحيحات: ${l.length}`);
} else {
  console.log("• ai_learnings ماكانش — تجاهلنا");
}

// --- 2) الأجوبة اللي خذات 👍 --------------------------------------------
const hasMessages = await client.query("SELECT to_regclass('public.messages') AS t");
if (hasMessages.rows[0].t) {
  const { rows: pairs } = await client.query(
    `WITH rated AS (
        SELECT id, conversation_id, content, meta,
               lag(content) OVER (PARTITION BY conversation_id ORDER BY created_at) AS prev,
               lag(role)    OVER (PARTITION BY conversation_id ORDER BY created_at) AS prev_role
          FROM messages
     )
     SELECT prev AS question, content AS answer
       FROM rated
      WHERE prev_role = 'user'
        AND meta IS NOT NULL
        AND (meta->>'rating') = 'up'
        AND length(trim(prev)) > 3
      ORDER BY 1
      LIMIT 5000`,
  );
  for (const r of pairs) {
    rows.push({
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: r.question.trim() },
        { role: "assistant", content: r.answer.trim() },
      ],
      metadata: { source: "feedback_up" },
    });
  }
  console.log(`• أجوبة 👍: ${pairs.length}`);
}

await client.end();

// --- كتابة -------------------------------------------------------------
const seen = new Set();
const deduped = rows.filter((r) => {
  const key = r.messages[1].content.slice(0, 200);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, deduped.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

console.log(`✅ ${deduped.length} سطر → ${OUT}`);
if (deduped.length < 100) {
  console.log("⚠️  أقل من 100 مثال: ما يكفيش لـ fine-tuning مفيد. جمع أكثر ولا استعمل RAG/الذاكرة.");
}
