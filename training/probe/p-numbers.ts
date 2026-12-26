import { liveNumbers } from "../../src/lib/web";

const Q = [
  "أسعار الذهب في الجزائر اليوم",
  "سعر الدولار مقابل الدينار الجزائري اليوم",
  "bitcoin price today",
  "سعر البيتكوين بالدولار",
  "كم سعر الأورو اليوم بالدينار",
  "نسبة البطالة في الجزائر 2026",
  "اشرح لي قانون أوم",
];

async function main() {
  for (const q of Q) {
    const t0 = Date.now();
    const r = await liveNumbers(q, 4000).catch(() => []);
    console.log(`\n### ${q}  → ${r.length} أرقام · ${Date.now() - t0}ms`);
    for (const n of r) console.log(`   • ${n.label} :: ${n.value.slice(0, 180)}`);
  }
}
main();
