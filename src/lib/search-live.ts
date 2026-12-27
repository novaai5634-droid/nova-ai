/**
 * search-live.ts — بحث ويب «مسؤول» (grounding-first)
 * ------------------------------------------------------------------
 * المشكل اللي كيحل: قبل، `/api/chat` كان كيسكراب Bing بلا فلترة ملاءمة،
 * فالنموذج كان كياخذ نتائج ماشي على الموضوع و يخترع الجواب (و كينسبو لمصدر غالط).
 *
 * هذي الطبقة:
 *   1. كتستعمل محرّكات متعددة من `web.ts` (Google News RSS + Wikipedia + DDG + Marginalia + Tavily إذا كاين مفتاح)
 *   2. كتحسب ملاءمة كل نتيجة مع السؤال (تطبيع عربي + تطابق كلمات + ثقة النطاق)
 *   3. كتحيّد النتائج اللي ما عندهاش علاقة (score = 0) — ماشي «أول 6 نتائج»
 *   4. إذا السؤال «حديث» (سعر/أخبار/اليوم) كتقرا صفحة أو جوج باش تجيب نص أحدث
 *   5. كترجّع درجة ثقة: good / weak / none — باش الـ route يقرّر يجاوب ولا يقول «ما لقيتش»
 */

import { readPage, webSearch as multiSearch } from "@/lib/web";

export type LiveResult = { title: string; url: string; snippet: string; date?: string };
export type LiveConfidence = "good" | "weak" | "none";
export type LiveSearch = {
  results: LiveResult[];
  confidence: LiveConfidence;
  /** عدد النتائج الخام قبل الفلترة — للتشخيص فقط */
  raw: number;
};

/** أسئلة كتطلب معلومة «دابا» — نسخة قديمة ما تنفعش */
const FRESH_RE =
  /(اليوم|دابا|ضك|الآن|حاليا|حالياً|سعر|أسعار|ثمن|price|now|today|current|news|أخبار|اخبار|نتيجة|مباراة|طقس|weather|من فاز|شكون فاز|متى|كم|شحال|2025|2026)/i;

/**
 * كاشف أسئلة اللي كتحتاج معلومة حيّة/متغيّرة (سعر، نتيجة، طقس، أخبار...).
 * كنخدمو بيه فـ الـ routing باش ما نخلّيوش النموذج يجاوب من راسو على حاجة متغيّرة.
 */
const LIVE_INTENT_RE =
  /(سعر|أسعار|اسعار|ثمن|بورصة|عملة|عملات|بيتكوين|دولار|يورو|ذهب|نفط|سهم|أسهم|اليوم|دابا|ضك|الآن|حاليا|حالياً|price|rates?|stock|crypto|news|أخبار|اخبار|خبر|نتيجة|نتائج|مباراة|دوري|من فاز|شكون فاز|شكون ربح|انتخابات|طقس|weather|آخر|اخر|جديد|رئيس الحالي|كم عمر|شحال)/i;

/** مسألة حسابية/رياضية مكتفية بذاتها ⇒ ما تحتاجش بحث حيّ */
const MATH_PROBLEM_RE =
  /(إذا كان|اذا كان|بنفس السعر|بنفس النسبة|احسب|حسب|قداش يساوي|شحال يساوي|كم يساوي|كم عدد|ما هو ناتج|مشتقة|تكامل|معادلة|أولي|اولي|قابل للقسمة|نسبة مئوية|تقريب إلى|شحال المسافة|شحال السرعه|شحال الزمن|المسافه|السرعه|التسارع|كتسير|كتمشي|يسير بسرعة)/i;

/** طلب برمجة صريح (SQL/كود/دالة) ⇒ ماشي بحث حيّ، حتى إلا كان فيه «اليوم» */
const CODE_TASK_RE =
  /(```|\bsql\b|\bselect\b.*\bfrom\b|\bpython\b|\bjavascript\b|\btypescript\b|\bjava\b|\bc\+\+|\bphp\b|دالة|استعلام|كود|برمجة|console\.log|\bdef\s+\w+\(|\bclass\s+\w+|كتبلي\s+كود)/i;

/** مسألة فيزياء/كيمياء بوحدات ⇒ تتحسب من الراس، ماشي بحث حيّ */
const SCI_PROBLEM_RE =
  /(\d\s*(m\/s|km\/h|m\/s2|kg|g\b|newton|joule|watt|volt|ohm|ampere|نيوتن|جول|واط|فولت|أوم|امبير|أمبير|متر|كم|كيلوغرام|غرام))|مول|ph\b|تركيز|ضغط|حجم/i;

/** علامات «دابا» الحقيقية فقط (ماشي كلمة دولار اللي كتجي فـ مسائل الحساب) */
const HARD_TIME_RE =
  /(اليوم|دابا|ضك|الآن|حاليا|حالياً|بورصة|بيتكوين|سهم|أسهم|سعر الصرف|صرافة|آخر الأخبار|اخر الاخبار|نتيجة مباراة|طقس)/i;

export function needsLiveData(text: string): boolean {
  const t = (text || "").trim();
  if (t.length < 3) return false;
  // 🛡️ حماية: مسألة حسابية فيها أرقام بلا علامة زمن حقيقية ⇒ نجاوبو من الراس، ما نبعثوهاش للبحث
  if (/\d/.test(t) && (MATH_PROBLEM_RE.test(t) || SCI_PROBLEM_RE.test(t)) && !HARD_TIME_RE.test(t)) return false;
  // طلب برمجة ⇒ ما نبعثوهش للبحث (كان كيرجع «ما لقيتش مصادر» على سؤال SQL)
  if (CODE_TASK_RE.test(t) && !/(سعر|أسعار|اخبار|أخبار|مباراة|نتيجة|طقس|من هو|شكون|رئيس|انتخابات)/.test(t)) return false;
  if (LIVE_INTENT_RE.test(t)) return true;
  // سنة حالية ولا السنة اللي فاتت = معلومات كتتبدّل
  const y = new Date().getFullYear();
  return new RegExp(`\\b(${y}|${y - 1})\\b`).test(t);
}

const TRUSTED_HOSTS = [
  "wikipedia.org",
  "wikidata.org",
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "bbc.co.uk",
  "aljazeera.net",
  "france24.com",
  "lemonde.fr",
  "nytimes.com",
  "theguardian.com",
  "investing.com",
  "coingecko.com",
  "coinmarketcap.com",
  "binance.com",
  "kucoin.com",
  "tradingview.com",
  "bitfinex.com",
  "morningstar.com",
  "finance.yahoo.com",
  "worldbank.org",
  "who.int",
  "un.org",
  "github.com",
  "stackoverflow.com",
  "developer.mozilla.org",
];

const STOP = new Set(
  (
    "في من على عن الى إلى و أو ثم لكن هو هي هم انا أنا نت نتا نتي شنو واش شكون كيفاش علاش قداش كي قداه " +
    "ما لا ولا راه راهو تاع لي ليها ليه ليك عليك منك فيك " +
    "what is are the a an of in on how why when where which who whom and or to for my me i you it this that " +
    "tell give show please about latest news today"
  ).split(/\s+/),
);

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[\u0623\u0625\u0622]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/[\u064B-\u0652]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return norm(s)
    .split(" ")
    .filter((w) => w.length > 2 && !STOP.has(w));
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function relevance(
  hit: { title: string; url: string; snippet: string },
  toks: string[],
  fresh: boolean,
): number {
  if (!toks.length) return 1;
  const t = norm(hit.title);
  const s = norm(hit.snippet);
  const u = norm(hostOf(hit.url).replace(/\./g, " "));
  let score = 0;
  for (const w of toks) {
    if (t.includes(w)) score += 3;
    else if (s.includes(w)) score += 1.5;
    else if (u.includes(w)) score += 0.5;
  }
  // نسبة التغطية: كيما كانت الكلمات المهمة مغطّاة، كيما الثقة تزيد
  const covered = toks.filter((w) => t.includes(w) || s.includes(w)).length;
  score += (covered / toks.length) * 4;
  const host = hostOf(hit.url);
  if (TRUSTED_HOSTS.some((h) => host.endsWith(h))) score += 1.5;
  if (hit.snippet.length > 120) score += 0.5;

  // روابط Google News هي redirects ماشي مقالات — كتنفع للأخبار، كتضرّ للمعلومات الثابتة
  const isNewsRedirect = host.endsWith("news.google.com");
  if (isNewsRedirect) score += fresh ? 1 : -2.5;

  // معلومة ثابتة (ماشي خبر) → الموسوعة عندها الأولوية
  if (!fresh && /(^|\.)wikipedia\.org$/.test(host)) score += 2;

  // سؤال «حديث»: النتيجة اللي فيها رقم/سعر حقيقي كتنفع أكثر من مقال توقعات
  if (fresh) {
    if (/(\d[\d.,\s]{2,})\s*(دولار|ألف|الف|USD|\$|يورو|درهم)/i.test(hit.snippet)) score += 2;
    if (/(توقعات|توقع|forecast|prediction|سنة 20(2[7-9]|3\d))/i.test(hit.title)) score -= 1.5;
  }

  return score;
}

/** شحال من كلمة مهمة من السؤال كاينة فـ النتيجة (0..1) */
function coverage(hit: { title: string; url: string; snippet: string }, toks: string[]): number {
  if (!toks.length) return 1;
  const hay = norm(hit.title) + " " + norm(hit.snippet);
  return toks.filter((w) => hay.includes(w)).length / toks.length;
}

/** معلومة موسوعية سريعة: كتصلح للمعلومات الثابتة (عاصمة، تعريف، تاريخ...) */
async function wikiFacts(q: string, limit = 3): Promise<LiveResult[]> {
  const out: LiveResult[] = [];
  for (const lang of ["ar", "en"]) {
    try {
      const r = await fetch(
        `https://${lang}.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(q)}&limit=${limit}`,
        { headers: { "User-Agent": "NovaAI/1.0" }, signal: AbortSignal.timeout(6000) },
      );
      if (!r.ok) continue;
      const d = (await r.json()) as { pages?: { title: string; key: string; description?: string; excerpt?: string }[] };
      for (const p of d.pages ?? []) {
        out.push({
          title: p.title,
          url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.key)}`,
          snippet: String(p.excerpt ?? p.description ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 320),
        });
      }
      if (out.length) break;
    } catch {
      /* ignore */
    }
  }
  return out;
}

/**
 * بحث ويب مسؤول. كيرجّع غير النتائج اللي عندها علاقة حقيقية بالسؤال.
 */
export async function liveSearch(query: string, limit = 6): Promise<LiveSearch> {
  // 🛡️ حزام أمان: هاد الدالة عمرها ما ترمي استثناء — إلا طاح شي حاجة، كنرجّعو "none"
  try {
    return await liveSearchInner(query, limit);
  } catch {
    return { results: [], confidence: "none", raw: 0 };
  }
}

async function liveSearchInner(query: string, limit = 6): Promise<LiveSearch> {
  const toks = tokens(query);
  const fresh = FRESH_RE.test(query);

  // سؤال «حديث» → نزيدو كلمة دالة الوقت باش المحرّكات ترجّع الأحدث
  const q = fresh && !/\b(20\d\d)\b/.test(query) ? `${query} ${new Date().getFullYear()}` : query;

  // معلومة ثابتة → نزيدو الموسوعة (multiSearch كتغلّب عليها الأخبار)
  const cleanForWiki = toks.join(" ");
  const [web, wiki] = await Promise.all([
    multiSearch(q, 4000).catch(() => []),
    fresh || cleanForWiki.length < 3 ? Promise.resolve([]) : wikiFacts(cleanForWiki, 3).catch(() => []),
  ]);
  const seen = new Set<string>();
  const hits: { title: string; url: string; snippet: string; date?: string }[] = [];
  for (const h of [...wiki, ...web]) {
    const k = (h.url || "").split("#")[0];
    if (!k || seen.has(k)) continue;
    seen.add(k);
    hits.push(h);
  }
  const raw = hits.length;
  if (!raw) return { results: [], confidence: "none", raw: 0 };

  const scored = hits
    .filter((h) => h.url && (h.title || h.snippet))
    .map((h) => ({ h, s: relevance(h, toks, fresh) }))
    // نحبسو النتائج بلا أي صلة، و حتّى اللي تغطيتها ضعيفة بزاف
    .filter((x) => x.s >= 2)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit);

  if (!scored.length) return { results: [], confidence: "none", raw };

  // أسئلة السعر/الأخبار: نقراو أول مصدرين باش نجيبو نص فيه الأرقام الحديثة
  if (fresh) {
    const top = scored.slice(0, 2);
    // ⏱️ سقف زمني: البحث ما يعلّقش الجواب — 2.5 ثانية و خلاص
    const pages: string[] = await Promise.race([
      Promise.all(
      top.map(async (x) => {
        // صفحات Google News هي redirects — readPage كترجّع والو مفيد
        if (hostOf(x.h.url).endsWith("news.google.com")) return "";
        try {
          return await readPage(x.h.url, 2500, 1400);
        } catch {
          return "";
        }
      }),
      ),
      new Promise<string[]>((resolve) => setTimeout(() => resolve(["", ""]), 2500)),
    ]);
    pages.forEach((txt, i) => {
      if (txt && txt.length > 200) scored[i].h = { ...scored[i].h, snippet: txt.slice(0, 900) };
    });
  }

  const results = scored.map((x) => ({
    title: x.h.title || hostOf(x.h.url),
    url: x.h.url,
    snippet: (x.h.snippet || "").trim(),
    date: x.h.date,
  }));

  // الثقة: لازم على الأقل نتيجتين و أعلى نتيجة تغطي جزء معتبر من السؤال
  const best = scored[0].s;
  const need = fresh ? 6 : 4;
  const hasNews = scored.some((x) => hostOf(x.h.url).endsWith("news.google.com"));
  // سؤال حديث بلا حتى مصدر خبري = ثقة ضعيفة (باش النموذج يصرّح و ما يخترعش)
  // 🔒 حماية من السؤال اللي ما عندو معنى: خاص أفضل نتيجة تغطي نص كلمات السؤال
  const bestCov = coverage(scored[0].h, toks);
  // 🔒 و خاص النتيجة تكون «حقيقية»: نطاق معروف، ولا عنوان محترم + نص كافي
  const topHost = hostOf(scored[0].h.url);
  const topTrusted = TRUSTED_HOSTS.some((h) => topHost.endsWith(h));
  const titleWords = (scored[0].h.title || "").trim().split(/\s+/).filter(Boolean).length;
  const solid = topTrusted || (titleWords >= 2 && (scored[0].h.snippet || "").length >= 80);
  const good = best >= need && bestCov >= 0.5 && solid && scored.length >= 2 && (!fresh || hasNews || topTrusted);
  const confidence: LiveConfidence = good ? "good" : "weak";

  return { results, confidence, raw };
}
