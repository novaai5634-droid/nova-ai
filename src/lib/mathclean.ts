/**
 * mathclean.ts — كيبدل رموز LaTeX اللي كيخرجها النموذج لرموز عادية مقروءة.
 * علاش: المحرّر تاعنا كيرندر Markdown برك (بلا KaTeX)، فـ \(x^2\) كانت كتبان
 * رموز خايبة للمستعمل. هنا كنصلّحوها server-side قبل ما تتسجّل و تتسرسل.
 *
 * ⚠️ ما كنلمسوش الكود: كلشي داخل ``` ... ``` كيبقى كيفما هو.
 */

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", n: "ⁿ", i: "ⁱ", "=": "⁼", "(": "⁽", ")": "⁾",
};

const SYMBOLS: [RegExp, string][] = [
  [/\\displaystyle\s*/g, ""],
  [/\\left|\\right/g, ""],
  [/\\cdot|\\times(?![a-z])/g, "·"],
  [/\\div/g, "÷"],
  [/\\pm/g, "±"],
  [/\\leq?|\\leqslant/g, "≤"],
  [/\\geq?|\\geqslant/g, "≥"],
  [/\\neq?|\\ne(?![a-z])/g, "≠"],
  [/\\approx/g, "≈"],
  [/\\equiv/g, "≡"],
  [/\\infty/g, "∞"],
  [/\\pi/g, "π"],
  [/\\alpha/g, "α"],
  [/\\beta/g, "β"],
  [/\\gamma/g, "γ"],
  [/\\delta/g, "δ"],
  [/\\Delta/g, "Δ"],
  [/\\theta/g, "θ"],
  [/\\lambda/g, "λ"],
  [/\\mu/g, "μ"],
  [/\\sigma/g, "σ"],
  [/\\omega/g, "ω"],
  [/\\int/g, "∫"],
  [/\\sum/g, "Σ"],
  [/\\prod/g, "∏"],
  [/\\sqrt/g, "√"],
  [/\\to|\\rightarrow/g, "→"],
  [/\\Rightarrow|\\implies/g, "⇒"],
  [/\\iff|\\Leftrightarrow/g, "⇔"],
  [/\\in(?![a-z])/g, "∈"],
  [/\\%|\\percent/g, "%"],
  [/\\(quad|qquad)/g, "  "],
  [/\\[,;:! ]/g, " "],
];

/** كيصلّح مقطع نص واحد (بلا كود) */
function cleanSegment(seg: string): string {
  let s = seg;

  // \frac{a}{b} → a/b  (بجوج مستويات)
  for (let i = 0; i < 3; i += 1) {
    const next = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2");
    if (next === s) break;
    s = next;
  }

  // \sqrt{x} → √(x)   و  \sqrt[n]{x} → n√(x)
  s = s.replace(/\\sqrt\s*\[([^\]]+)\]\s*\{([^{}]*)\}/g, "$1√($2)");
  s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)");
  s = s.replace(/√\s*\{([^{}]*)\}/g, "√($1)");

  // \text{...} / \mathrm{...} / \mathbf{...} → النص برك
  s = s.replace(/\\(?:text|mathrm|mathbf|operatorname|mbox)\s*\{([^{}]*)\}/g, "$1");

  // ^{...} → أس مرتفع
  s = s.replace(/\^\{([^{}]*)\}/g, (_m, g1: string) => {
    const chars = [...g1];
    if (chars.every((c) => SUP[c])) return chars.map((c) => SUP[c]).join("");
    return `^(${g1})`;
  });
  // ^x (حرف ولا رقم واحد)
  s = s.replace(/\^([0-9n])(?![0-9a-z])/g, (_m, g1: string) => SUP[g1] ?? `^${g1}`);

  // _{...} فيها أرقام برك → رمز تحت
  s = s.replace(/_\{?([0-9]{1,3})\}?/g, "_$1");

  // الرموز
  for (const [re, rep] of SYMBOLS) s = s.replace(re, rep);

  // delimiters
  s = s.replace(/\$\$([\s\S]*?)\$\$/g, "$1");
  s = s.replace(/\\\[([\s\S]*?)\\\]/g, "$1");
  s = s.replace(/\\\(([\s\S]*?)\\\)/g, "$1");
  s = s.replace(/\$/g, "");

  // \\ (سطر جديد فـ LaTeX) و \{ \} و \_
  s = s.replace(/\\\\/g, "\n");
  s = s.replace(/\\([{}_%&#])/g, "$1");

  // تنظيف المسافات و الأسطر الفارغة الزايدة
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.replace(/[ \t]+\n/g, "\n");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s;
}

/** كيصلّح جواب كامل: كيخلّي الكود كما هو */
export function plainMath(input: string): string {
  if (!input || (!input.includes("\\") && !input.includes("$"))) return input;
  const parts = input.split(/```/);
  return parts
    .map((part, i) => (i % 2 === 1 ? part : cleanSegment(part)))
    .join("```");
}
