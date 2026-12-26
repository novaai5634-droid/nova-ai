#!/usr/bin/env node
/**
 * eval-providers.mjs — كيقيس المزوّدين المجانيين مباشرة (بلا التطبيق، بلا جلسة).
 *
 * الهدف: نشوفو بالأرقام شكون كيعطي: أعلى نسبة نجاح · أقل زمن · أقل أخطاء.
 *
 * التشغيل:
 *   node training/eval-providers.mjs                 # 20 سؤال × كل المزوّدين
 *   node training/eval-providers.mjs --limit 40
 *   node training/eval-providers.mjs --only kilo-auto/free
 *
 * اختياري: GROQ_API_KEY · VAAYA_API_KEY · CHUTES_API_KEY (كيتزادو أوتوماتيك إلا كانو موجودين)
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { score } from "./lib/score.mjs";

const args = process.argv.slice(2);
const arg = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i === -1 ? d : args[i + 1];
};

const LIMIT = Number(arg("limit", 20));
const ONLY = arg("only", null);
const DELAY = Number(arg("delay", 800));
const OUT = arg("out", "reports/provider-eval.json");

const SYSTEM =
  "أنت Nova AI، مساعد ذكي دقيق. جاوب بنفس لغة ولهجة المستخدم (دارجة جزائرية إلا كتب بيها). " +
  "الجواب المباشر أولاً ثم التفصيل. لا تخترع أرقام ولا مصادر. الكود كامل و قابل للتشغيل.";

// --- قائمة المزوّدين المجانيين ------------------------------------------------
const PROVIDERS = [
  { id: "kilo-auto/free", label: "Kilo · auto-free", url: "https://api.kilo.ai/api/gateway", key: null, model: "kilo-auto/free" },
  { id: "intellect-4:free", label: "Kilo · INTELLECT-4", url: "https://api.kilo.ai/api/gateway", key: null, model: "prime-intellect/intellect-4:free" },
  { id: "solar-mini-free", label: "Kilo · Solar Mini", url: "https://api.kilo.ai/api/gateway", key: null, model: "upstage/solar-mini-4-5-free" },
  { id: "flint-free", label: "Kilo · Flint 1.1", url: "https://api.kilo.ai/api/gateway", key: null, model: "recursive/flint-v1.1:free" },
];
if (process.env.GROQ_API_KEY) {
  PROVIDERS.push({ id: "groq/gpt-oss-120b", label: "Groq · gpt-oss-120b", url: "https://api.groq.com/openai/v1", key: process.env.GROQ_API_KEY, model: "gpt-oss-120b" });
}
if (process.env.VAAYA_API_KEY) {
  PROVIDERS.push({ id: "vaaya", label: "Vaaya · free", url: "https://vaaya.ai/api/llm/v1", key: process.env.VAAYA_API_KEY, model: arg("vaaya-model", "kimi-k2") });
}
if (process.env.CHUTES_API_KEY) {
  PROVIDERS.push({ id: "chutes", label: "Chutes · free", url: "https://llm.chutes.ai/v1", key: process.env.CHUTES_API_KEY, model: arg("chutes-model", "deepseek-ai/DeepSeek-V3") });
}

// --- اختيار أسئلة متنوّعة (سؤال واحد من كل مجال) -----------------------------
const all = readFileSync(resolve(import.meta.dirname, "evals/questions.jsonl"), "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((c) => (c.must_include ?? []).length);

const perCat = new Map();
for (const c of all) if (!perCat.has(c.category)) perCat.set(c.category, c);
let cases = [...perCat.values()];
const rest = all.filter((c) => !cases.includes(c));
while (cases.length < LIMIT && rest.length) cases.push(rest.shift());
cases = cases.slice(0, LIMIT);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(p, question) {
  const t0 = Date.now();
  const headers = { "Content-Type": "application/json" };
  if (p.key) headers.Authorization = `Bearer ${p.key}`;
  try {
    const res = await fetch(`${p.url}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: p.model,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: question },
        ],
        max_tokens: 900,
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const ms = Date.now() - t0;
    const text = await res.text();
    if (!res.ok) return { ok: false, ms, answer: "", error: `HTTP ${res.status} ${text.slice(0, 120)}` };
    const j = JSON.parse(text);
    const answer = j?.choices?.[0]?.message?.content ?? "";
    return { ok: true, ms, answer, error: answer ? "" : "empty" };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, answer: "", error: String(e?.message ?? e).slice(0, 120) };
  }
}

const targets = ONLY ? PROVIDERS.filter((p) => p.id.includes(ONLY)) : PROVIDERS;
console.log(`▶ ${cases.length} سؤال × ${targets.length} مزوّد\n`);

const report = [];
for (const p of targets) {
  let pass = 0, err = 0, totalMs = 0;
  const fails = [];
  for (const c of cases) {
    const r = await ask(p, c.question);
    totalMs += r.ms;
    if (!r.ok) {
      err++;
      fails.push(`${c.id}: ${r.error}`);
    } else {
      const s = score(c, r.answer);
      if (s.pass) pass++;
      else fails.push(`${c.id}: ${s.reason}`);
    }
    await sleep(DELAY);
  }
  const rate = Math.round((pass / cases.length) * 100);
  const avg = Math.round(totalMs / cases.length);
  report.push({ id: p.id, label: p.label, pass, total: cases.length, rate, errors: err, avgMs: avg, fails });
  console.log(`${String(rate).padStart(3)}%  ${p.label.padEnd(22)} ${pass}/${cases.length} · ${avg}ms · errors ${err}`);
  for (const f of fails.slice(0, 3)) console.log(`      ↳ ${f}`);
}

const best = [...report].sort((a, b) => b.rate - a.rate || a.avgMs - b.avgMs)[0];
console.log(`\n🏆 الأقوى: ${best.label} — ${best.rate}% فـ ${best.avgMs}ms`);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), cases: cases.length, report }, null, 2));
console.log(`📄 التقرير: ${OUT}`);
