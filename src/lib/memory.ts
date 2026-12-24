/**
 * memory.ts — الذاكرة طويلة المدى (بلا ما نبدلو الـ DB)
 * ------------------------------------------------------------------
 * كنستعملو نفس الجدول `ai_learnings` (userId + triggerQuery + learnedFact + category)
 * اللي كاين من قبل، و كنخزّنو فيه حقائق ثابتة على المستعمل:
 *   - identity   : الاسم
 *   - location   : المدينة / البلاد
 *   - work       : المهنة / الدراسة
 *   - preference : اللغة / الأسلوب اللي كيفضّل
 * و التصحيحات كيبقاو بـ category = general (كيما كان).
 *
 * الاستخراج كيتم بـ heuristics (بلا نداء نموذج) ⇒ صفر زيادة فـ الوقت.
 */

export type MemoryCategory = "identity" | "location" | "work" | "preference";
export type MemoryFact = { category: MemoryCategory; fact: string };

const NAME_RE = [
  /(?:اسمي|سميتي|سميتي هو|كنسمى|كيسميوني|نسميني|اسمك\s*هو)\s*[:،,]?\s*([\p{L}][\p{L}\s'’-]{1,40})/iu,
  /(?:my name is|i am called|call me)\s+([\p{L}][\p{L}\s'’-]{1,40})/iu,
  /(?:je m'appelle|mon nom est)\s+([\p{L}][\p{L}\s'’-]{1,40})/iu,
];

const LOCATION_RE = [
  /(?:نسكن|كنسكن|ساكن|كنساكن|أنا ساكن|انا ساكن|كنتسكن|أنا من|انا من|راني من|نعيش في|كنعيش في)\s*(?:فـ|في|ب|بـ)?\s*([\p{L}][\p{L}\s'’-]{1,40})/iu,
  /(?:i live in|i'm from|i am from)\s+([\p{L}][\p{L}\s'’-]{1,40})/iu,
  /(?:j'habite à|je vis à|je suis de)\s+([\p{L}][\p{L}\s'’-]{1,40})/iu,
];

const WORK_RE = [
  /(?:كنتخدم|كنخدم|نخدم|خدّام|أنا مهندس|انا مهندس|أنا طالب|انا طالب|كنقرا|أنا أستاذ|انا استاذ)\s*(?:فـ|في|ك|بـ|ب)?\s*([\p{L}][\p{L}\s'’-]{1,50})/iu,
  /(?:i work as|i work at|i study|i'm a student at)\s+([\p{L}][\p{L}\s'’-]{1,50})/iu,
];

const PREF_RE = [
  /(?:جاوبني|رد علي|كتب لي|هضر معايا|تکلم معي|تكلم معي)\s*(بالعربية|بالدارجة|بالفرنسية|بالانجليزية|بالإنجليزية|بالأنجليزية|بالعربية الفصحى)/iu,
  /(?:answer|reply|talk to me|speak)\s+(?:in\s+)?(arabic|darija|french|english)/iu,
];

/** كتنقّي القيمة من علامات الترقيم و الكلمات الزايدة */
function cleanValue(raw: string): string {
  let v = raw
    .replace(/\s+/g, " ")
    .replace(/^[\s:،,.-]+/, "")
    .replace(/^(هو|هي)\s+/, "")
    .trim();
  // نحبسو عند أول علامة ترقيم / رابط جملة
  v = v.split(/[.!?؟\n،;؛]/)[0].trim();
  // نحبسو ملي يبدا كلام جديد: "و ..." / "and ..."
  v = v.split(/\s+و\s+|\s+and\s+|\s+et\s+/)[0].trim();
  // 3 كلمات كحد أقصى للأسماء/الأماكن
  const words = v.split(" ").slice(0, 3);
  v = words.join(" ").replace(/[،,.\-–]+$/, "").trim();
  return v;
}

/** كنستخرجو الحقائق الثابتة من رسالة المستعمل */
const BAD_VALUES = new Set([
  "ها","هي","هو","هم","هما","فيه","فيها","فينا","فيك","في","من","على","لي","ليه","واش","شنو","كيفاش","علاش",
  "you","it","there","here","that","this","a","an","the","and","or","me","my",
]);

export function detectMemoryFacts(message: string): MemoryFact[] {
  const text = (message || "").trim();
  if (text.length < 5 || text.length > 800) return [];
  // 🚫 الأسئلة ما كيدكّلروش حقائق: «فينا نسكن؟» ماشي حقيقة
  if (/[?؟]\s*$/.test(text)) return [];
  const out: MemoryFact[] = [];

  const tryRes = (res: RegExp[], category: MemoryCategory, label: string) => {
    for (const re of res) {
      const m = re.exec(text);
      if (!m || !m[1]) continue;
      const val = cleanValue(m[1]);
      if (val.length < 2 || val.length > 60) continue;
      // ما ناخدوش كلمات زايدة كيما "هو" ولا "من"
      if (BAD_VALUES.has(val.toLowerCase())) continue;
      // بقايا أفعال ولا ضمائر = ماشي حقيقة
      if (/(نسكن|كنسكن|كنتخدم|نخدم|اسمي|كنسمى)\b/.test(val)) continue;
      out.push({ category, fact: `${label}: ${val}` });
      return;
    }
  };

  tryRes(NAME_RE, "identity", "اسم المستعمل");
  tryRes(LOCATION_RE, "location", "مدينة/بلاد المستعمل");
  tryRes(WORK_RE, "work", "مهنة/دراسة المستعمل");
  tryRes(PREF_RE, "preference", "تفضيل اللغة");

  return out.slice(0, 4);
}
