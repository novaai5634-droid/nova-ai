/**
 * documents.ts — وضع المستندات: تحليل نصوص طويلة (عشرات الصفحات) بموديل صغير.
 * الطريقة: تقطيع ⇒ استخراج ملاحظات من كل جزء (map) ⇒ تجميع و جواب نهائي (reduce).
 * كل الدوال كتاخد callAI كـ dependency ⇒ قابلة للاختبار محلياً بلا شبكة.
 */
import { chunkText, isLongDocument } from "./chunk";

export type Msg = { role: "system" | "user" | "assistant"; content: string };
export type CallAI = (msgs: Msg[], opts?: { temperature?: number }) => Promise<string>;

export type DocOptions = {
  text: string;
  query: string;
  callAI: CallAI;
  chunkChars?: number;
  maxChunks?: number;
  concurrency?: number;
  perChunkMs?: number;
  isArabic?: boolean;
};

export type DocResult = {
  answer: string;
  notes: string[];
  chunks: number;
  used: number;
  truncated: boolean;
  failedChunks: number;
};

const DEFAULT_QUERY_AR =
  "لخّص هاد المستند: الفكرة العامة، أهم 7 أرقام، أهم التواريخ، و التوصيات أو المخاطر.";
const DEFAULT_QUERY_EN =
  "Summarize this document: the main idea, the 7 most important numbers, key dates, and recommendations or risks.";

/** كيفصل المستند على السؤال (سؤال: … / Q: … / آخر سطر فيه ؟) */
export function splitDocAndQuery(text: string, arabic = true): { doc: string; query: string } {
  const t = (text || "").trim();
  if (!t) return { doc: "", query: arabic ? DEFAULT_QUERY_AR : DEFAULT_QUERY_EN };

  const marker = /(?:^|\n)\s*(?:سؤال|السؤال|question|q)\s*[::]\s*/i;
  const m = marker.exec(t);
  if (m) {
    const idx = m.index + m[0].length;
    const doc = t.slice(0, m.index).trim();
    const query = t.slice(idx).trim();
    if (doc.length > 500 && query.length > 3) return { doc, query };
  }

  // آخر فقرة كتسالي بـ ؟ و قصيرة ⇒ هي السؤال
  const lines = t.split("\n").filter((l) => l.trim());
  const last = lines[lines.length - 1] ?? "";
  if (last.trim().length <= 300 && /[?؟]\s*$/.test(last.trim()) && t.length - last.length > 500) {
    return { doc: t.slice(0, t.length - last.length).trim(), query: last.trim() };
  }

  if (!isLongDocument(t)) return { doc: t, query: arabic ? DEFAULT_QUERY_AR : DEFAULT_QUERY_EN };
  return { doc: t, query: arabic ? DEFAULT_QUERY_AR : DEFAULT_QUERY_EN };
}

async function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** map: استخراج من كل جزء */
export async function runDocumentQA(o: DocOptions): Promise<DocResult> {
  const arabic = o.isArabic ?? true;
  const chunkChars = o.chunkChars ?? 6000;
  const maxChunks = o.maxChunks ?? 14;
  const concurrency = o.concurrency ?? 4;
  const perChunkMs = o.perChunkMs ?? 20000;

  const chunks = chunkText(o.text, chunkChars, maxChunks);
  if (!chunks.length) {
    return { answer: arabic ? "ما كاينش نص نقراه. لصق المستند من بعد السؤال." : "No text to read.", notes: [], chunks: 0, used: 0, truncated: false, failedChunks: 0 };
  }

  const query = o.query.trim() || (arabic ? DEFAULT_QUERY_AR : DEFAULT_QUERY_EN);
  const mapSys = arabic
    ? "أنت مستخرج معلومات دقيق. كتقرا جزء من مستند و كتستخرج منه فقط ما يتعلق بالسؤال: أرقام، تواريخ، أسماء، شروط، نتائج. ممنوع تأليف أو تخمين. إلا ما كانش شي حاجة مفيدة قول: لا شيء. ردّك نقاط قصيرة برك."
    : "You are a precise information extractor. Read part of a document and extract only what relates to the question: numbers, dates, names, conditions, results. Never invent. If nothing useful, reply: nothing. Answer as short bullets only.";

  const notes: string[] = new Array(chunks.length).fill("");
  let failedChunks = 0;

  // تنفيذ متوازي بحد أقصى concurrency
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const i = cursor++;
      const c = chunks[i]!;
      const out = await withTimeout(
        o.callAI(
          [
            { role: "system", content: mapSys },
            { role: "user", content: `${arabic ? "السؤال" : "Question"}: ${query}\n\n${arabic ? "الجزء" : "Part"} ${c.index}/${chunks.length}:\n${c.text}` },
          ],
          { temperature: 0 },
        ),
        perChunkMs,
        "",
      );
      const clean = (out || "").trim();
      if (!clean || /^لا شيء\.?$|^nothing\.?$/i.test(clean)) {
        if (!clean) failedChunks++;
        notes[i] = "";
      } else {
        notes[i] = `[ج${c.index}] ${clean}`;
      }
    }
  });
  await Promise.all(workers);

  const used = notes.filter(Boolean).length;
  const joined = notes.filter(Boolean).join("\n\n");

  if (!joined) {
    return {
      answer: arabic
        ? "ما لقيتش فـ هاد المستند شي معلومة تتعلق بالسؤال. واش تقدر توضّح شنو كتقلب عليه بالضبط؟"
        : "I couldn't find anything in this document related to the question. Can you clarify what exactly you're looking for?",
      notes: [],
      chunks: chunks.length,
      used: 0,
      truncated: chunks.length >= maxChunks,
      failedChunks,
    };
  }

  const reduceSys = arabic
    ? "أنت محلّل مستندات. عندك ملاحظات مستخرجة من أجزاء مستند طويل، كل واحدة موسومة برقم الجزء [ج1] [ج2]… جاوب على السؤال اعتماداً على هاد الملاحظات فقط. كل معلومة تنسبها لرقم الجزء. إلا كانت الملاحظات ناقصة قول شنو ناقص. بلا حشو."
    : "You are a document analyst. You have notes extracted from parts of a long document, each tagged [ج1] [ج2]… Answer the question using only these notes. Cite the part number for each claim. If something is missing, say so. No filler.";

  const finalPrompt = arabic
    ? `السؤال: ${query}\n\nملاحظات الأجزاء (${used}/${chunks.length}):\n${joined.slice(0, 12000)}\n\nعطي الجواب النهائي منظّم.`
    : `Question: ${query}\n\nPart notes (${used}/${chunks.length}):\n${joined.slice(0, 12000)}\n\nGive the final structured answer.`;

  const answer = await withTimeout(
    o.callAI(
      [
        { role: "system", content: reduceSys },
        { role: "user", content: finalPrompt },
      ],
      { temperature: 0.1 },
    ),
    60000,
    "",
  );

  const fallback = arabic
    ? `ملاحظات مستخرجة من المستند (${used}/${chunks.length} جزء):\n\n${joined}`
    : `Notes extracted from the document (${used}/${chunks.length} parts):\n\n${joined}`;

  return {
    answer: (answer || "").trim() || fallback,
    notes: notes.filter(Boolean),
    chunks: chunks.length,
    used,
    truncated: chunks.length >= maxChunks,
    failedChunks,
  };
}
