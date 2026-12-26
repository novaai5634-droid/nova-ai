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

const RESCORE_EARLY = args.includes("--rescore");
if (!COOKIE && !RESCORE_EARLY) {
  console.error("✖ حط NOVA_COOKIE. بدون جلسة الـ API كيرجع 401.");
  process.exit(1);
}

const RESCORE = arg("rescore", null);
const file = resolve(import.meta.dirname ?? ".", "evals/questions.jsonl");
let cases = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
if (ONLY) cases = cases.filter((c) => c.category === ONLY);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
import { score } from "./lib/score.mjs";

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
    answer =
      j.assistant?.content ?? j.content ?? j.message?.content ?? j.answer ?? "";
    if (!answer && j.errorCode) answer = `[[error:${j.errorCode}]]`;
  } catch {
    answer = text;
  }
  return { status: res.status, ms, answer };
}

if (RESCORE) {
  // إعادة تصحيح نتائج محفوظة بلا أي نداء API (قياس نزيه)
  const prev = JSON.parse(readFileSync(resolve(import.meta.dirname ?? ".", RESCORE), "utf8"));
  const byId = new Map(cases.map((c) => [c.id, c]));
  let pass = 0;
  const rows = [];
  for (const r of prev.results) {
    const c = byId.get(r.id);
    const s = c ? score(c, r.answer ?? "") : { pass: false, reason: "no-case" };
    if (s.pass) pass++;
    rows.push({ id: r.id, category: r.category, pass: s.pass, reason: s.reason });
  }
  console.log(`↻ إعادة تصحيح ${rows.length} جواب محفوظ (بلا API)`);
  for (const r of rows.filter((x) => !x.pass)) console.log(`❌ ${r.id.padEnd(12)} ${r.reason}`);
  console.log(`\n=== بعد التصحيح: ${pass}/${rows.length} (${Math.round((pass / rows.length) * 100)}%) · كان ${prev.passed}/${prev.total}`);
  writeFileSync(OUT.replace(/\.json$/, "-rescore.json"), JSON.stringify({ from: RESCORE, pass, total: rows.length, rows }, null, 2));
  process.exit(0);
}

const results = [];
console.log(`▶ ${cases.length} سؤال ضد ${BASE}\n`);

for (const c of cases) {
  const { status, ms, answer } = await ask(c.question);
  const s = status === 200 ? score(c, answer) : { pass: false, reason: `HTTP ${status}` };
  results.push({ id: c.id, category: c.category, status, ms, pass: s.pass, reason: s.reason, answer: answer.slice(0, 6000) });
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
