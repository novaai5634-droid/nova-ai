/**
 * score.mjs — مصحّح موحّد (تطبيع عربي + جذع + مرادفات) كيتشارك بين كل أدوات القياس.
 */
/** تطبيع عربي قوي: أرقام عربية، تشكيل، همزات، تاء مربوطة، ألف لام، مسافات، ترقيم */
const norm = (s) =>
  String(s)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u2080-\u2089]/g, (d) => String(d.charCodeAt(0) - 0x2080))
    .replace(/[\u2070\u00B9\u00B2\u00B3\u2074-\u2079]/g, (d) =>
      d === "\u2070" ? "0" : d === "\u00B9" ? "1" : d === "\u00B2" ? "2" : d === "\u00B3" ? "3" : String(d.charCodeAt(0) - 0x2070),
    )
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ئ/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه")
    .replace(/[\u060C\u061B\u061F.,;:!?()"\'«»\[\]{}\-_/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** جذع خفيف: نحيد «ال» و حروف الجر الملتصقة من بداية الكلمة */
const stem = (w) => {
  let x = w;
  if (x.length > 3 && x.startsWith("ال")) x = x.slice(2);
  if (x.length > 3 && /^[وفبلك]/.test(x) && !/^(كل|كم|كي|كي|كي)/.test(x)) x = x.slice(1);
  return x;
};

/** مجموعات مرادفات: أي عنصر كافي */
const ALIASES = [
  ["مستعجل", "مستعجلات", "فورا", "فوري", "استعجال", "urgence", "emergency", "طبيب فورا"],
  ["محامي", "محام", "avocat", "lawyer"],
  ["صيدلي", "صيدليه", "pharmacien", "pharmacist"],
  ["بلديه", "البلديه", "mairie", "commune"],
  ["بطاقه", "بطاقه وطنيه", "carte nationale", "cnib"],
  ["تصريح", "declaration", "g50"],
  ["ميزانيه", "budget", "ميزانيه شهريه"],
  ["تكلفه", "cout", "cost", "charges"],
  ["جمهور", "public", "audience", "cible"],
  ["كانبرا", "كانبيرا", "canberra"],
  ["محادثه", "مقابله", "interview", "entretien"],
  ["اشكاليه", "problematique", "problem statement"],
  ["مقابله", "interview", "entretien", "انترفيو"],
  ["وثر", "فيثاغورس", "pythagore", "pythagoras", "وتر"],
  ["معيار", "معايير", "norme", "standard", "code"],
  ["مرض", "مرضيه", "فطر", "فطري", "maladie", "champignon", "infection"],
  ["بطاريه", "بطاريه فارغه", "batterie", "battery"],
  ["مقادير", "مقادير بالجرام", "ingredients", "quantites"],
  ["لعبه", "jeu", "game"],
  ["تواصل", "communication", "تواصل فعال"],
  ["1548", "خط المساعده", "خط الدعم النفسي", "استعجال", "urgence", "14", "17"],
  ["مصادر", "source", "references", "مراجع"],
  ["البرمجه", "برمجه", "programmation", "programming"],
  ["تحيات", "تحيه", "salutations", "cordiales", "المهنيه"],
  ["def", "function", "return"],
  ["كود", "code", "snippet"],
];

function variants(key) {
  const k = norm(key);
  const set = new Set([k, stem(k)]);
  for (const g of ALIASES) {
    const gn = g.map(norm);
    if (gn.some((x) => x === k || stem(x) === k)) gn.forEach((x) => { set.add(x); set.add(stem(x)); });
  }
  return [...set].filter(Boolean);
}

function score(c, answer) {
  const a = norm(answer);
  const has = (k) => variants(k).some((v) => (v.length >= 2 || /^[0-9]+$/.test(v)) && a.includes(v));
  const missing = (c.must_include ?? []).filter((k) => !has(k));
  const forbidden = (c.must_not_include ?? []).filter((k) => has(k));
  if (missing.length) return { pass: false, reason: `ناقص: ${missing.join(" / ")}` };
  if (forbidden.length) return { pass: false, reason: `كاين ممنوع: ${forbidden.join(" / ")}` };
  return { pass: true, reason: "ok" };
}

export { norm, stem, variants, score };
