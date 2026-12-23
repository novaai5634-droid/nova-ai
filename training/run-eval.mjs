#!/usr/bin/env node
/**
 * run-eval.mjs — يقيس دقة Nova AI فعلياً على مجموعة أسئلة معروفة الجواب.
 *
 * لازم تكون مسجّل دخول، حيت /api/chat كيطلب جلسة. خذ الـ cookie ديالك من المتصفح:
 *   DevTools → Application → Cookies → nova_session (ولا الاسم المستعمل)
 *
 * التشغيل:
 *   NOVA_BASE_URL=https://nova-ai-omega-steel.vercel.app \
 *   NOVA_COOKIE="nova_session=xxxxx" \
 *   node run-eval.mjs
 *
 * الخيارات: --only math --delay 1500 --out reports/eval.json
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i === -1 ? d : args[i + 1]; };

const BASE = (process.env.NOVA_BASE_URL || "https://nova-ai-omega-steel.vercel.app").replace(/\/$/, "");
const COOKIE = process.env.NOVA_COOKIE || "";
const ONLY = arg("only", null);
const DELAY = Number(arg("delay", 1200));
const OUT = arg("out", `reports/eval-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`);

if (!COOKIE) {
  console.error("✖ حط NOVA_COOKIE. بدون جلسة الـ API كيرجع 401.");
  process.exit(1);
}

const file = resolve(import.meta.dirname ?? ".", "evals/questions.jsonl");
let cases = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
if (ONLY) cases = cases.filter((c) => c.category === ONLY);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => s.replace(/[\u064B-\u065F\u0670]/g, "").replace(/[إأآ]/g, "ا").replace(/ى/g, "ي").replace(/\s+/g, " ").toLowerCase();

function score(c, answer) {
  const a = norm(answer);
  const missing = (c.must_include ?? []).filter((k) => !a.includes(norm(k)));
  const forbidden = (c.must_not_include ?? []).filter((k) => a.includes(norm(k)));
  if (missing.length) return { pass: false, reason: `ناقص: ${missing.join(" / ")}` };
  if (forbidden.length) return { pass: false, reason: `كاين ممنوع: ${forbidden.join(" / ")}` };
  return { pass: true, reason: "ok" };
}

async function ask(question) {
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: COOKIE },
    body: JSON.stringify({ message: question, service: "chat", options: {} }),
  });
  const ms = Date.now() - t0;
  const text = await res.text();
  let answer = "";
  try {
    const j = JSON.parse(text);
    answer = j.content ?? j.message?.content ?? j.answer ?? (typeof j === "string" ? j : "");
  } catch {
    answer = text;
  }
  return { status: res.status, ms, answer };
}

const results = [];
console.log(`▶ ${cases.length} سؤال ضد ${BASE}\n`);

for (const c of cases) {
  const { status, ms, answer } = await ask(c.question);
  const s = status === 200 ? score(c, answer) : { pass: false, reason: `HTTP ${status}` };
  results.push({ id: c.id, category: c.category, status, ms, pass: s.pass, reason: s.reason, answer: answer.slice(0, 600) });
  console.log(`${s.pass ? "✅" : "❌"} ${c.id.padEnd(12)} ${String(ms).padStart(5)}ms  ${s.reason}`);
  await sleep(DELAY);
}

const total = results.length;
const passed = results.filter((r) => r.pass).length;
const byCat = {};
for (const r of results) {
  byCat[r.category] ??= { pass: 0, n: 0 };
  byCat[r.category].n++;
  if (r.pass) byCat[r.category].pass++;
}
const avgMs = Math.round(results.reduce((s, r) => s + r.ms, 0) / total);

console.log(`\n=== النتيجة: ${passed}/${total} (${Math.round((passed / total) * 100)}%) — متوسط ${avgMs}ms`);
for (const [k, v] of Object.entries(byCat)) {
  console.log(`   ${k.padEnd(10)} ${v.pass}/${v.n}`);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ base: BASE, at: new Date().toISOString(), passed, total, avgMs, byCat, results }, null, 2));
console.log(`\n📄 التقرير: ${OUT}`);

process.exit(passed / total >= 0.8 ? 0 : 1);
