import { chunkText, chunkStats } from "../../src/lib/chunk";

// وثيقة صناعية: 60 "صفحة" فيها أرقام فريدة
const parts: string[] = [];
for (let i = 1; i <= 60; i++) {
  parts.push(
    `## الصفحه ${i}\nهذا نص تجريبي للصفحه ${i}. رقم العقد الخاص بها هو ${1000 + i * 7}. ` +
      `تم التوقيع بتاريخ 2026-01-${String((i % 28) + 1).padStart(2, "0")} مع الشريك رقم ${i}. ` +
      `المبلغ الإجمالي ${(i * 1234).toLocaleString("en-US")} دج. ملاحظات إضافية بلا معنى باش نطول النص `.repeat(3),
  );
}
const doc = parts.join("\n");
const st = chunkStats(doc);
const cs = chunkText(doc);
console.log("chars:", st.chars, "chunks:", st.chunks, "truncated:", st.truncated);
console.log("avg chunk:", Math.round(doc.length / cs.length));
// فحص: كاين أرقام خاصة مبعثرة، هل الأجزاء كتغطيهم كامل؟
const all = cs.map((c) => c.text).join("");
const needles = [1007, 1050, 1200, 1400, 1000 + 60 * 7];
console.log("needles found:", needles.map((n) => `${n}:${all.includes(String(n))}`).join(" "));

// تغطية كاملة: كل صفحه من 1..60 خاصها تبان فـ الأجزاء
const joined = cs.map((c) => c.text).join("\n");
const missing = [];
for (let i = 1; i <= 60; i++) if (!joined.includes(`الصفحه ${i}`)) missing.push(i);
console.log("pages missing:", missing.length ? missing.join(",") : "لا شيء ✅");
console.log("stats:", JSON.stringify(chunkStats(doc)));
