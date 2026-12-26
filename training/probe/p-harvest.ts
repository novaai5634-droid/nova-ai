import { webSearch, harvestNumbers } from "../../src/lib/web";
const Q = [
  "أسعار الذهب في الجزائر اليوم",
  "سعر الدولار مقابل الدينار الجزائري اليوم",
  "bitcoin price today",
  "نسبة البطالة في الجزائر 2026",
];
async function main() {
  for (const q of Q) {
    const t0 = Date.now();
    const hits = await webSearch(q, 4500);
    const h = await harvestNumbers(hits.slice(0, 3).map((x) => x.url), 3500, q);
    const facts = h.flatMap((x) => x.facts);
    console.log(`\n### ${q}`);
    console.log(`  hits=${hits.length} · pages_with_facts=${h.length} · facts=${facts.length} · ${Date.now() - t0}ms`);
    for (const f of facts.slice(0, 3)) console.log("   •", f.slice(0, 140));
  }
}
main();
