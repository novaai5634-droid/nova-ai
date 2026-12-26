import { webSearch, harvestNumbers, isArabic } from "../../src/lib/web";

const Q = [
  "أسعار الذهب في الجزائر اليوم",
  "سعر الدولار مقابل الدينار الجزائري اليوم",
  "bitcoin price today",
  "نسبة البطالة في الجزائر 2026",
];
const PRICE_INTENT_RE =
  /سعر|ثمن|أسعار|اسعار|صرف|عملة|دولار|يورو|ذهب|بيتكوين|بطالة|تضخم|price|prix|cours|rate|how much|دينار/i;

async function main() {
  for (const q of Q) {
    const t0 = Date.now();
    let res = await webSearch(q, 4500);
    let facts = await harvestNumbers(res.slice(0, 3).map((r) => r.url), 3500, q);
    const before = facts.reduce((n, f) => n + f.facts.length, 0);
    const msBefore = Date.now() - t0;
    let retried = false;
    if (!before && PRICE_INTENT_RE.test(q)) {
      retried = true;
      const alt = isArabic(q) ? `${q} سعر اليوم مباشر` : `${q} live price today`;
      const res2 = await webSearch(alt, 4000);
      const extra = res2.filter((r) => r.url && !res.some((x) => x.url === r.url));
      if (extra.length) {
        res = [...res, ...extra].slice(0, 8);
        facts = await harvestNumbers(res.map((r) => r.url), 3000, q, 6);
      }
    }
    const after = facts.reduce((n, f) => n + f.facts.length, 0);
    console.log(`\n### ${q}${retried ? "  [RETRY]" : ""}`);
    console.log(`  facts before=${before} · after=${after} · ${msBefore}ms → ${Date.now() - t0}ms`);
    for (const f of facts.slice(0, 2)) for (const x of f.facts.slice(0, 3)) console.log(`   • [${f.index}] ${x.slice(0, 120)}`);
  }
}
main();
