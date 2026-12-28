/**
 * pdf-text.ts — تنظيف نص PDF العربي (المشاكل الحقيقية فـ محاضرات الجزائر):
 * 1) Presentation Forms (ﺊﺷﺎﻨﻟا) ⇒ حروف عادية (NFKC).
 * 2) سطور مقلوبة (كتابة بصرية من اليسار) ⇒ نعكسوها.
 * 3) أرقام مقلوبة (5151 ⇒ 1515) ⇒ نصلحوها.
 * 4) لام-ألف مكسّرة (اإلسالمية ⇒ الإسلامية).
 */

/** NFKC + نمط اللام-ألف اللي كيتكسّر فـ الاستخراج */
export function fixArabicLetters(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/\u0627\u0644\u0625/g, "\u0627\u0644\u0625")
    .replace(/اإل/g, "الإ")
    .replace(/األ/g, "الأ")
    .replace(/اآل/g, "الآ")
    .replace(/امل/g, "الم")
    // لام-ألف مكسورة فـ كلمات شائعة
    .replace(/الإسال/g, "الإسلام")
    .replace(/األو/g, "الأو")
    .replace(/الألو/g, "الأول")
    .replace(/\u0640/g, ""); // تطويل
}

const AR_RE = /[\u0600-\u06FF]/;
const LAT_RE = /[A-Za-z]/;

/** هل السطر مقلوب؟ — إشارات قوية للعربي البصري المقلوب */
export function looksReversed(line: string): boolean {
  if (!line.trim()) return false;
  const words = line.split(/\s+/).filter((w) => AR_RE.test(w) && w.length > 2);
  if (words.length < 3) return false;
  // إشارات «مقلوب»: كلمة كتبدا بـ ة (مستحيل) · كلمة كتسالي بـ «لا» ولا «ال»
  const revSignals =
    words.filter((w) => w.startsWith("\u0629")).length +
    words.filter((w) => /\u0644\u0627$|\u0627\u0644$/.test(w)).length;
  // إشارات «عادي»: كلمة كتبدا بـ «ال» · كلمة كتسالي بـ ة
  const normSignals =
    words.filter((w) => w.startsWith("\u0627\u0644")).length +
    words.filter((w) => w.endsWith("\u0629")).length;
  return revSignals >= 2 && revSignals > normSignals;
}

/** عكس سطر (كلمات + حروف) */
export function reverseLine(line: string): string {
  // الأرقام: خاصنا نعرفو واش هي معكوسة أصلاً ولا لا (كل PDF وطباعتو)
  const runs = line.match(/\d{3,4}/g) ?? [];
  const plausible = (x: number) => x >= 1200 && x <= 2035;
  const bad = runs.filter((d) => !plausible(Number(d))).length;
  const good = runs.length - bad;
  const digitsWereReversed = bad > good; // مثال: 5151 ⇒ 1515

  const out = line
    .split(/\s+/)
    .reverse()
    .map((w) => [...w].reverse().join(""))
    .join(" ");

  // إلا كانت الأرقام كانت صحيحة قبل العكس ⇒ كنرجعوها لترتيبها (1571 بدل 1751)
  if (runs.length && !digitsWereReversed) {
    return out.replace(/\d{3,4}/g, (d) => [...d].reverse().join(""));
  }
  return out;
}

/** تصحيح الأرقام المقلوبة: 5151 ⇒ 1515 (غير إلا كانت النتيجة سنة معقولة) */
export function fixReversedNumbers(s: string): string {
  return s.replace(/\b\d{4}\b/g, (d) => {
    const n = Number(d);
    const rev = Number([...d].reverse().join(""));
    const plausible = (x: number) => x >= 1000 && x <= 2100;
    if (!plausible(n) && plausible(rev)) return String(rev);
    return d;
  });
}

/** التنظيف الكامل */
export function normalizePdfText(raw: string): string {
  const src = (raw || "").replace(/\r\n?/g, "\n");
  const lines = src.split("\n").map((line) => {
    const fixed = fixArabicLetters(line).trim();
    const reversed = looksReversed(fixed) ? reverseLine(fixed) : fixed;
    return reversed; // الأرقام كيتعالجو فـ reverseLine (حسب طباعة كل ملف)
  });
  return lines
    .join("\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** جودة تقريبية 0..100 (نسبة الحروف العربية مقارنة بالرموز الغريبة) */
export function textQuality(t: string): number {
  const s = (t || "").replace(/\s/g, "");
  if (!s.length) return 0;
  const ar = (s.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (s.match(/[A-Za-z]/g) ?? []).length;
  const odd = (s.match(/[\uFB50-\uFDFF\uFE70-\uFEFF\uFFFD]/g) ?? []).length;
  const good = ar + latin;
  return Math.max(0, Math.min(100, Math.round((100 * good) / (good + odd * 2))));
}
