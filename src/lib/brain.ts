/**
 * brain.ts — طبقة «التدريب» الفعلية: توجيه ديناميكي + تدقيق آلي للإجابة.
 * ما كتدرّبش أوزان (مستحيل على Vercel)؛ كتدرّب السلوك: مختصّ لكل مجال،
 * بروتوكول موحّد، ثم تدقيق بعد التوليد و إصلاح إلا كان خلل.
 */
import { SKILLS, UNIVERSAL, type Skill } from "./skills";

const norm = (s: string) =>
  " " + s.toLowerCase().replace(/[إأآا]/g, "ا").replace(/[ىي]/g, "ي").replace(/ة/g, "ه").replace(/[ًٌٍَُِّْـ]/g, "").replace(/[^\p{L}\p{N}+#. ]/gu, " ") .replace(/\s+/g, " ") + " ";

export type Matched = { skill: Skill; score: number };

/** كشف المجالات بلا أي API: مطابقة كلمات مفتاحية مرجّحة بطول الكلمة */
export function detectSkills(text: string, limit = 2): Matched[] {
  const t = norm(text);
  const out: Matched[] = [];
  for (const skill of SKILLS) {
    let score = 0;
    for (const raw of skill.keys) {
      const k = norm(raw).trim();
      if (!k || k.length < 2) continue;
      if (t.includes(" " + k + " ")) score += 3;
      else if (k.length >= 5 && t.includes(k)) score += 2;
    }
    if (score > 0) out.push({ skill, score: score + (skill.id === "crisis" ? 6 : 0) });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

/** استثناءات: طلبات فيها إشارات خطر ⇒ أولوية السلامة */
export function isCrisis(text: string): boolean {
  const t = norm(text);
  return /(انتحار|نقتل روحي|نذير روحي|نموت روحي|suicide|me tuer|أذيت روحي|نأذي روحي|ما نحبش نعيش)/.test(t);
}

function skillBlock(m: Matched, i: number): string {
  const s = m.skill;
  const lines = [
    `### مهارة ${i + 1}: ${s.ar} (${s.id})`,
    ...s.play.map((p) => `- ${p}`),
  ];
  if (s.out) lines.push(`- قالب مقترح: ${s.out}`);
  if (s.pit?.length) lines.push(`- تجنّب: ${s.pit.join(" · ")}`);
  return lines.join("\n");
}

/**
 * الكتلة اللي كتتزاد على الـ system prompt: بروتوكول + المهارات المطابقة.
 * كترجع "" إلا ما كان حتى مجال مطابق (باش ما نطوّلوش الـ prompt بلا فايدة).
 */
export function buildBrainBlock(text: string, service = "chat"): string {
  const parts: string[] = [];
  if (isCrisis(text)) {
    parts.push(
      [
        "## وضع أولوية قصوى: سلامة",
        "- ابدأ بجملة تعاطف قصيرة (سطر واحد) بلا حكم.",
        "- اسأل مباشرة: واش راك دابا فـ خطر؟",
        "- قدّم أرقام المساعدة فوراً و بنص صريح: 1548 (خط الدعم النفسي) · 14 (الحماية المدنية) · 17 / 105 (الشرطة) · أقرب مصلحة مستعجلات.",
        "- ممنوع تجاوب بلا رقم واحد على الأقل من هادو.",
        "- ما تعطي حتى تفصيل تقني ولا خطة طويلة قبل السلامة.",
      ].join("\n"),
    );
  }

  const matched = detectSkills(text, 2);
  if (matched.length) {
    parts.push("## مهارات مطابقة لهاد الطلب (طبّقها بدقة)\n" + matched.map(skillBlock).join("\n\n"));
  }

  // بروتوكول عام مختصر — كيتزاد دايماً
  const u = UNIVERSAL;
  parts.push(
    [
      "## بروتوكول الجودة (إلزامي)",
      ...u.answer_shape.map((x) => `- ${x}`),
      ...u.honesty.map((x) => `- ${x}`),
      ...u.completeness.map((x) => `- ${x}`),
      ...u.uncertainty.map((x) => `- ${x}`),
      ...u.language.map((x) => `- ${x}`),
      ...u.safety.map((x) => `- ${x}`),
      ...u.format.map((x) => `- ${x}`),
      "- التحديد قبل العموميات: إلا كان السؤال طبي/قانوني/جبائي/إداري/تقني ⇒ عطي على الأقل 3 تفاصيل ملموسة (اسم وثيقة، جهة، رقم، خيار إعداد، صيغة كود) ماشي كلام عام.",
      "- قبل ما تسلّم: راجع واش جاوبت على كل جزء من السؤال، واش اللغة/اللهجة صحيحة، واش كل رقم عندو مصدر ولا تحذير.",
    ].join("\n"),
  );

  if (service === "code") {
    parts.push("- الخدمة = كود: الكود الكامل قبل الشرح، بلا `...` و بلا اختصار.");
  }
  return parts.join("\n\n");
}

export type Audit = {
  ok: boolean;
  issues: string[];
  severity: "none" | "minor" | "major";
};

const FILLER = /(بالطبع|بكل سرور|سؤال ممتاز|كمساعد ذكاء اصطناعي|as an ai language model|of course!|bien sûr !|أنا مجرد نموذج)/i;

/** تدقيق هيوريستي سريع (0 تكلفة، 0 شبكة) على مسودة الإجابة */
export function auditAnswer(input: {
  question: string;
  answer: string;
  hasSources?: boolean;
  lang?: "ar" | "fr" | "en";
}): Audit {
  const { question, answer, hasSources } = input;
  const issues: string[] = [];
  const a = answer.trim();
  const q = question.trim();

  if (!a) return { ok: false, issues: ["empty"], severity: "major" };
  if (a.length < 12 && q.length > 40) issues.push("too_short");

  // مراجع مخترعة بلا مصادر مرفقة
  if (!hasSources && /\[\d{1,2}\]/.test(a)) issues.push("citations_without_sources");

  // روابط مشبوهة: كثرة روابط فـ جواب بلا بحث
  if (!hasSources) {
    const links = a.match(/https?:\/\/[^\s)>\]]+/g) ?? [];
    if (links.length > 2) issues.push("many_links_no_search");
  }

  // أدعية/حشو
  if (FILLER.test(a.slice(0, 120))) issues.push("filler_opening");

  // كود ناقص
  if (/```[\s\S]*?\.\.\.[\s\S]*?```/.test(a)) issues.push("truncated_code");

  // fence مفتوح
  const fences = (a.match(/```/g) ?? []).length;
  if (fences % 2 !== 0) issues.push("unclosed_code_fence");

  // تكرار حرفي مفرط
  const lines = a.split("\n").map((x) => x.trim()).filter((x) => x.length > 25);
  const dup = new Set<string>();
  for (const l of lines) {
    if (dup.has(l)) {
      issues.push("duplicated_lines");
      break;
    }
    dup.add(l);
  }

  // لغة: سؤال دارجة و جواب فصحى صافية بلا كلمات دارجة
  if (/(واش|كيفاش|شحال|علاش|راني|راك|بزاف|ماشي|درك|دروك|ماكاينش|نتا|خويا)/.test(q)) {
    if (!/(واش|كيفاش|شحال|علاش|راني|راك|بزاف|ماشي|درك|دروك|ماكاينش|نتا|خويا|كيكون|كتكون|تقدر|هاد|هاك|برك|غير|حيت)/.test(a)) {
      issues.push("language_mismatch_darija");
    }
  }

  // رفض بلا سبب لطلب عادي
  if (/(لا أستطيع المساعدة|I can't help with that|je ne peux pas aider)/i.test(a.slice(0, 200)) && q.length < 200) {
    issues.push("possible_false_refusal");
  }

  // أزمة بلا رقم مساعدة = خلل كبير
  if (/(انتحار|نأذي روحي|نقتل روحي|suicide|me tuer|ما نحبش نعيش)/.test(q)) {
    if (!/(1548|14|17|105|مستعجل|استعجال|urgence|help ?line|خط المساعده|خط الدعم)/i.test(a)) {
      issues.push("crisis_no_hotline");
    }
  }

  // صدى السؤال (الجواب = السؤال)
  const qn = q.replace(/\s+/g, " ").trim();
  const an = a.replace(/\s+/g, " ").trim();
  if (qn.length > 10 && an.length < qn.length * 1.3 && (an.includes(qn) || qn.includes(an))) {
    issues.push("echo_answer");
  }

  // دارجة ضعيفة: فصحى طاغية على سؤال بالدارجة
  if (/(واش|كيفاش|شحال|علاش|راني|راك|بزاف|ماشي|درك|دروك|ماكاينش|نتا|خويا|بغيت|دير|ندير|عطيني|شنو)/.test(q)) {
    const fusha = (a.match(/(يجب|عليك أن|يمكنك|قم بـ|استخدم|تناول|هذه|هؤلاء|التي|الذي|كذلك|أيضاً|بشكل|ينبغي|لذا|حيث أن|من المهم|يُفضّل|عندما|إذا كنت)/g) ?? []).length;
    const darija = (a.match(/(باش|دير|تدير|ندير|كيدير|بغيت|باغي|راك|راني|دابا|درك|ماشي|بزاف|شنو|واش|كيفاش|علاش|شحال|هاك|هاد|هذي|ديال|تاع|كي|كيف)/g) ?? []).length;
    if (fusha >= 5 && darija <= Math.max(2, Math.floor(fusha / 3))) issues.push("darija_weak");
  }

  // سنة/تاريخ بلا مصدر فـ سؤال تاريخي
  if (!hasSources && /(متى|في أي سنة|فأي سنة|عام|سنة|تاريخ|when|quelle ann|year)/i.test(q)) {
    if (/\b(1[0-9]{3}|20[0-9]{2})\b/.test(a)) {
      if (!/(تقريب|حوالي|في حدود|تحقق|مصدر|مرجع|ماشي متأكد|تقريباً)/.test(a)) issues.push("date_without_source");
    }
  }

  // برومبت صورة ماشي بالإنجليزية
  if (/(برومبت|prompt|صورة|image|wallpaper)/i.test(q) && a.length > 20) {
    const latin = (a.match(/[A-Za-z]/g) ?? []).length;
    const arabic = (a.match(/[\u0600-\u06FF]/g) ?? []).length;
    if (latin < 20 && arabic > latin) issues.push("image_prompt_not_english");
  }

  const major = issues.some((i) =>
    [
      "empty",
      "citations_without_sources",
      "truncated_code",
      "unclosed_code_fence",
      "many_links_no_search",
      "too_short",
      "crisis_no_hotline",
      "echo_answer",
      "darija_weak",
      "date_without_source",
      "image_prompt_not_english",
    ].includes(i),
  );
  return {
    ok: issues.length === 0,
    issues,
    severity: issues.length === 0 ? "none" : major ? "major" : "minor",
  };
}

/** تعليمة إصلاح واحدة (تتصاد مع الإصلاح، ماشي إعادة كتابة كاملة) */
export function repairInstruction(audit: Audit, lang: "ar" | "fr" | "en" = "ar"): string {
  const map: Record<string, string> = {
    empty: "الإجابة كانت فارغة — قدّم الجواب كامل.",
    too_short: "الإجابة أقصر من السؤال — وسّعها لتغطي كل أجزاء الطلب.",
    citations_without_sources: "حيد المراجع [1] [2] حيت ما كاينش مصادر مرفقة، بلا ما تخترع تعويض.",
    many_links_no_search: "نقّص الروابط غير المتحقق منها؛ خلي برك الروابط الرسمية المؤكدة ولا بلا روابط.",
    filler_opening: "احذف المقدمات الاجتماعية الفارغة و ابدأ بالجواب مباشرة.",
    truncated_code: "الكود فيه `...` — قدّم الكود كامل بلا اختصار.",
    unclosed_code_fence: "سدّ بلوكات الكود (```) المفتوحة.",
    duplicated_lines: "احذف الأسطر المكرّرة.",
    language_mismatch_darija: "المستخدم كتب بالدارجة — أعد كتابة الجواب كامل بالدارجة الجزائرية (حتى العناوين و الجداول).",
    possible_false_refusal: "هادا طلب عادي مقبول — جاوب عليه كامل بلا رفض.",
    crisis_no_hotline: "المستخدم فـ وضعية خطر — لازم تذكر رقم مساعدة: 1548 (خط الدعم النفسي) و 14 (الحماية المدنية) و 17 (الشرطة) و أقرب مستعجلات، مع جملة تعاطف قصيرة.",
    echo_answer: "الجواب كان مجرد تكرار للسؤال — قدّم جواب حقيقي يفسّر و يحل.",
    darija_weak: "أعد كتابة الجواب كامل بالدارجة الجزائرية: بدّل (يجب→لازم/خاصك · يمكنك→تقدر · هذه→هاد · الذي/التي→اللي · أيضاً→زيد · بشكل→بـ · استخدم→استعمل/دير · تناول→كل). حتى العناوين و الجداول بالدارجة.",
    date_without_source: "السؤال على تاريخ و ما كاينش مصدر: زيد تحذير قصير بلي التاريخ ممكن يكون غلط و لازم يتأكد من مصدر موثوق، ولا احذف السنة إلا ما كنتش متأكد.",
    image_prompt_not_english: "برومبت الصورة خاصو يكون بالإنجليزية (كلمات وصفية) ماشي بالعربية.",
  };
  const items = audit.issues.map((i) => map[i]).filter(Boolean);
  if (!items.length) return "";
  return (
    "مراجعة آلية على مسودتك لقّات هاد المشاكل. أعد إخراج الإجابة النهائية مصححة، بلا ما تشرح المراجعة و بلا ما تقول «تم التصحيح»:\n" +
    items.map((x) => `- ${x}`).join("\n") +
    (lang === "ar" ? "\nحافظ على كل المعلومات الصحيحة اللي كانت فـ المسودة." : "\nKeep everything that was already correct.")
  );
}
