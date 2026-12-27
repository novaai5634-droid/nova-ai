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

/** كتنقي الملاحظة: تحيّد «لا شيء» و الفراغات و التكرار */
export function cleanNote(raw: string): string {
  const txt = (raw || "").replace(/\r/g, "").trim();
  if (!txt) return "";
  const lines = txt
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[-*•·]|\d{1,2}[.)])\s*/, "").trim())
    .filter((l) => l.length > 1 && !/^(لا شيء|لاشي|nothing|none|لا توجد معلومات)\.?$/i.test(l));
  const uniq = [...new Set(lines)];
  return uniq.join(" · ").slice(0, 900);
}

/**
 * استخراج حتمي بلا AI: أكواد، مبالغ، تواريخ، نسب، أرقام كبيرة.
 * كيخدم كشبكة أمان ملي المزوّد يفشل على جزء ⇒ ما نضيّعوش المعلومات الحرجة.
 */
export function fallbackExtract(text: string, max = 18): string {
  const t = text || "";
  // ترتيب: الأندر أولاً (أكواد/تواريخ) قبل الأرقام الكثيرة
  const pats: RegExp[] = [
    /\b[A-Z]{2,}[-/]\d{2,}[A-Z0-9-]*\b/g,
    /\d{1,2}\s+(?:جانفي|فيفري|مارس|أفريل|ماي|جوان|جويلية|أوت|سبتمبر|أكتوبر|نوفمبر|ديسمبر)\s+\d{4}/g,
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\d+(?:[.,]\d+)?\s*%/g,
    /\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d+)?\s*(?:دج|دينار|DZD|USD|EUR|\$|€)/g,
    /\b\d{5,}\b/g,
  ];
  const found: string[] = [];
  for (const re of pats) {
    let perPat = 0;
    for (const m of t.matchAll(re)) {
      const v = m[0].trim();
      if (v.length < 3 || found.includes(v)) continue;
      found.push(v);
      perPat++;
      if (perPat >= 5 || found.length >= max) break;
    }
    if (found.length >= max) break;
  }
  return found.join(" · ");
}

async function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

/** map: استخراج من كل جزء */
export async function runDocumentQA(o: DocOptions): Promise<DocResult> {
  const arabic = o.isArabic ?? true;
  const chunkChars = o.chunkChars ?? 6000;
  const maxChunks = o.maxChunks ?? 10;
  const concurrency = o.concurrency ?? 3;
  const perChunkMs = o.perChunkMs ?? 40000;

  const chunks = chunkText(o.text, chunkChars, maxChunks);
  if (!chunks.length) {
    return { answer: arabic ? "ما كاينش نص نقراه. لصق المستند من بعد السؤال." : "No text to read.", notes: [], chunks: 0, used: 0, truncated: false, failedChunks: 0 };
  }

  const query = o.query.trim() || (arabic ? DEFAULT_QUERY_AR : DEFAULT_QUERY_EN);
  const mapSys = arabic
    ? "أنت مستخرج معلومات. كتقرا جزء من مستند و كتستخرج منه الأرقام، التواريخ، الأسماء، الشروط، و النتائج المتعلقة بالسؤال. ردّك نقاط قصيرة جداً، كل نقطة رقم ولا اسم ولا جملة واحدة. ممنوع تأليف. إلا كان الجزء ما فيه حتى شي معلومة مفيدة ردّ بالضبط: لا شيء."
    : "You are an information extractor. Read part of a document and extract numbers, dates, names, conditions and results relevant to the question. Reply with very short bullets. Never invent. If nothing useful, reply exactly: nothing.";

  /** محاولة ثانية بسيطة إلا فشل الجزء (timeout/خطأ مزوّد) */
  const retrySys = arabic
    ? "استخرج من هاد الجزء كل رقم و تاريخ و اسم علم موجود، حتى إلا ما كانش مرتبط بالسؤال. نقاط قصيرة برك. إلا ما كان والو قول: لا شيء."
    : "Extract every number, date and proper noun from this part, even if unrelated. Short bullets. If none, say: nothing.";

  const notes: string[] = new Array(chunks.length).fill("");
  let failedChunks = 0;

  // تنفيذ متوازي بحد أقصى concurrency
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const i = cursor++;
      const c = chunks[i]!;
      const mkUser = (sys: string) => [
        { role: "system" as const, content: sys },
        {
          role: "user" as const,
          content: `${arabic ? "السؤال" : "Question"}: ${query}\n\n${arabic ? "الجزء" : "Part"} ${c.index}/${chunks.length}:\n${c.text}`,
        },
      ];
      let out = await withTimeout(o.callAI(mkUser(mapSys), { temperature: 0 }), perChunkMs, "");
      let clean = cleanNote(out);
      if (!clean) {
        // محاولة ثانية (نفس الجزء، برومبت أعمق و نتسناو أكثر)
        out = await withTimeout(o.callAI(mkUser(retrySys), { temperature: 0 }), perChunkMs, "");
        clean = cleanNote(out);
      }
      if (!clean) {
        // شبكة أمان حتمية: نستخرجو الأرقام/الأكواد/التواريخ من نص الجزء بلا AI
        const det = fallbackExtract(c.text);
        if (det) {
          notes[i] = `[ج${c.index}] (استخراج تلقائي) ${det}`;
        } else {
          failedChunks++;
          notes[i] = "";
        }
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

  const numbers = [...new Set((joined.match(/\d[\d.,]{2,}/g) ?? []).filter((n) => n.replace(/\D/g, "").length >= 3))].slice(0, 12);
  const fallback = arabic
    ? `ملاحظات مستخرجة من المستند (${used}/${chunks.length} جزء):\n\n${joined}` +
      (numbers.length ? `\n\n📌 **أرقام مفتاحية لقيتها فـ المستند:** ${numbers.join(" · ")}` : "")
    : `Notes extracted from the document (${used}/${chunks.length} parts):\n\n${joined}` +
      (numbers.length ? `\n\n📌 **Key numbers found:** ${numbers.join(" · ")}` : "");

  return {
    answer: (answer || "").trim() || fallback,
    notes: notes.filter(Boolean),
    chunks: chunks.length,
    used,
    truncated: chunks.length >= maxChunks,
    failedChunks,
  };
}
