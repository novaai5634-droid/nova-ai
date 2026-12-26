/**
 * eval-search.mjs — قياس جودة البحث محلياً (بلا نشر، بلا جلسة).
 *
 * كيشغّل نفس كود البحث (`src/lib/web.ts`) على استعلامات حقيقية، و كيقارن:
 *   SEARCH_EXTRA=0  → الخط القديم
 *   SEARCH_EXTRA=1  → مع المصادر الجديدة (v27)
 *
 * التشغيل:
 *   npx tsx training/eval-search.mjs            # الجوج (A/B)
 *   SEARCH_EXTRA=1 npx tsx training/eval-search.mjs
 */
import { webSearch } from "../src/lib/web";

// must = بدائل مقبولة (أي واحد كفاية) — مقياس صارم: الجواب خاصو يبان فـ أول 6 نتائج
const CASES = [
  { q: "عاصمة أستراليا", must: ["كانبرا", "كانبيرا"], label: "ar/جواب محدد" },
  { q: "من هو مخترع المصباح الكهربائي", must: ["إديسون", "اديسون", "edison"], label: "ar/جواب محدد" },
  { q: "ما هي عاصمة كندا", must: ["أوتاوا", "اونتاريو", "ottawa", "أوتاوا"], label: "ar/جواب محدد" },
  { q: "أسعار الذهب في الجزائر اليوم", must: ["ذهب", "الذهب"], label: "ar/أخبار" },
  { q: "نتيجة مباراة الجزائر اليوم", must: ["الجزائر"], label: "ar/رياضة" },
  { q: "سعر البيتكوين اليوم بالدولار", must: ["بيتكوين", "bitcoin", "btc"], label: "ar/عملات" },
  { q: "capital of australia", must: ["canberra"], label: "en/جواب محدد" },
  { q: "who invented the telephone", must: ["bell", "graham"], label: "en/جواب محدد" },
  { q: "python asyncio best practices", must: ["asyncio"], label: "en/برمجة" },
  { q: "next.js 15 app router caching", must: ["caching", "cache"], label: "en/برمجة" },
  { q: "algeria inflation rate 2026", must: ["inflation"], label: "en/اقتصاد" },
  { q: "who is the ceo of openai", must: ["altman", "sam"], label: "en/أشخاص" },
];

const norm = (s) => s.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");

async function run(extra) {
  process.env.SEARCH_EXTRA = extra;
  const rows = [];
  for (const c of CASES) {
    const t0 = Date.now();
    let hits = [];
    try {
      hits = await webSearch(c.q, 4500);
    } catch {
      hits = [];
    }
    const ms = Date.now() - t0;
    const top = hits.slice(0, 6);
    const blob = norm(top.map((h) => `${h.title} ${h.snippet}`).join(" "));
    const hit = c.must.some((w) => blob.includes(norm(w)));
    const wantHits = hit ? c.must.length : 0;
    const providers = [...new Set(top.map((h) => h.provider ?? "?"))].join(",");
    rows.push({ ...c, n: hits.length, ms, hit, wantHits, providers, top: top.map((h) => ({ t: h.title.slice(0, 70), u: h.url.slice(0, 70) })) });
  }
  const hitRate = Math.round((rows.filter((r) => r.hit).length / rows.length) * 100);
  const avgN = Math.round(rows.reduce((s, r) => s + r.n, 0) / rows.length);
  const avgMs = Math.round(rows.reduce((s, r) => s + r.ms, 0) / rows.length);
  return { extra, hitRate, avgN, avgMs, rows };
}

const only = process.argv[2];
if (only === "0" || only === "1") {
  const r = await run(only);
  for (const row of r.rows) {
    console.log(`${row.hit ? "✅" : "❌"} ${row.label.padEnd(16)} ن=${String(row.n).padStart(2)} ${String(row.ms).padStart(5)}ms  ${row.providers}`);
  }
  console.log(`SUM extra=${only} · تغطية ${r.hitRate}% · نتائج ${r.avgN} · زمن ${r.avgMs}ms`);
  process.exit(0);
}
const before = await run("0");
const after = await run("1");

const show = (r, title) => {
  console.log(`\n=== ${title} (SEARCH_EXTRA=${r.extra})`);
  for (const row of r.rows) {
    console.log(` ${row.hit ? "✅" : "❌"} ${row.label.padEnd(18)} ن=${String(row.n).padStart(2)} · ${String(row.ms).padStart(5)}ms · ${row.providers}`);
  }
  console.log(` ↳ الإجمالي: تغطية ${r.hitRate}% · متوسط نتائج ${r.avgN} · متوسط زمن ${r.avgMs}ms`);
};

show(before, "قبل");
show(after, "بعد");

console.log(`\n📊 الفرق: تغطية ${before.hitRate}% → ${after.hitRate}% · نتائج ${before.avgN} → ${after.avgN} · زمن ${before.avgMs}ms → ${after.avgMs}ms`);
