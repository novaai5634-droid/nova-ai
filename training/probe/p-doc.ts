import { runDocumentQA, splitDocAndQuery } from "../../src/lib/documents";

// مستند صناعي: 40 جزء، و فيه 4 "إبر" (needles) مبعثرة
const lines: string[] = [];
for (let i = 1; i <= 120; i++) {
  lines.push(
    `الفصل ${i}: تكلمنا فيه على العمليات و الأرقام. ${i % 7 === 0 ? `رقم سري خاص هو NEEDLE-${i}. ` : ""}` +
      `المبلغ ${(i * 987).toLocaleString("en-US")} دج، التاريخ 2026-0${(i % 9) + 1}-15. `.repeat(4),
  );
}
const doc = lines.join("\n") + "\n\nسؤال: شنو هي الأرقام السرية NEEDLE و شحال عددهم؟";

// موديل مزيّف (mock) باش نختبرو المنطق بلا شبكة: كيردّ على كل جزء بملاحظة فيها الإبر
let calls = 0;
const mock = async (msgs: { role: string; content: string }[]) => {
  calls++;
  const u = msgs[msgs.length - 1]!.content;
  if (msgs[0]!.content.includes("محلّل مستندات")) return "[جواب نهائي] الأرقام السرية هي NEEDLE-7,14,…";
  const found = [...u.matchAll(/NEEDLE-\d+/g)].map((m) => m[0]);
  return found.length ? found.map((f) => `- ${f}`).join("\n") : "لا شيء";
};

async function main() {
const { doc: d, query } = splitDocAndQuery(doc);
console.log("doc chars:", d.length, "| query:", query.slice(0, 60));
const r = await runDocumentQA({ text: d, query, callAI: mock, chunkChars: 3000, maxChunks: 14 });
console.log("chunks:", r.chunks, "| used:", r.used, "| truncated:", r.truncated, "| failed:", r.failedChunks, "| calls:", calls);
console.log("answer:", r.answer.slice(0, 120));
console.log("notes sample:", r.notes.slice(0, 3));
// كل الإبر الموجودة فـ المستند، هل تلقاو؟
const allNeedles = [...doc.matchAll(/NEEDLE-\d+/g)].map((m) => m[0]);
const inNotes = allNeedles.filter((n) => r.notes.join(" ").includes(n));
console.log(`needles: ${allNeedles.length} · captured in notes: ${inNotes.length}`);
}
main();
