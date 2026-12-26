/**
 * nova web.ts — طبقة الإنترنت العامة (بدون أي مفتاح إجباري)
 * ------------------------------------------------------------------
 * • webSearch(): بحث حقيقي على الويب من عدة محركات/مواقع بالتوازي
 *      - Google News RSS  (أي موضوع، عربي/فرنسي/إنجليزي، نتائج جديدة)
 *      - Wikipedia        (موسوعة، أي لغة)
 *      - DuckDuckGo IA     (تعريفات وكيانات)
 *      - Marginalia        (محتوى تقني/بحثي)
 *      - Tavily            (اختياري: إذا حطيت TAVILY_API_KEY → بحث بمستوى جوجل)
 * • readPage(): يقرا صفحة ويب كاملة ويحولها لنص
 * • cache: 10 دقائق لكل استعلام
 */

export type WebHit = {
  title: string;
  url: string;
  snippet: string;
  provider: string;
  date?: string;
};

/* ----------------------------- helpers ----------------------------- */

export function env(name: string): string | undefined {
  const g = globalThis as unknown as { process?: { env?: Record<string, string | undefined> } };
  const v = g.process && g.process.env ? g.process.env[name] : undefined;
  return v && v.length > 0 ? v : undefined;
}

const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

export function normalizeAr(s: string): string {
  return s
    .replace(AR_DIACRITICS, "")
    .replace(/\u0623|\u0625|\u0622/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u0640/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripAl(s: string): string {
  return s.replace(/(^|\s)ال(?=[\u0621-\u064A]{2,})/g, "$1");
}

export function isArabic(s: string): boolean {
  return /[\u0600-\u06FF]/.test(s);
}

const STOP = new Set(
  ("شنو واش شكون فين كيفاش علاش قداش كي قداه ولا ولاو راهي راهو تاع تاعك لي ليها هو هي على في من عن الى إلى" +
    " what is are the a an of in on how why when where which who whom and or to for my me i you it this that" +
    " tell give show please about مع من في واش كيفاش علاه").split(/\s+/)
);

/** استعلام نظيف صالح للمحركات */
export function cleanQuery(q: string): string {
  const n = normalizeAr(stripAl(q))
    .replace(/[؟?!.،,;:"'()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = n.split(" ").filter((w) => w.length > 1 && !STOP.has(w));
  const out = (words.length ? words : n.split(" ")).slice(0, 12).join(" ");
  return out.length > 1 ? out : q.trim();
}

/** اسم مكان/عنوان كما هو (بدون إزالة ال التعريف ولا التشكيل الزائد) */
export function cleanQueryLight(q: string): string {
  return q
    .replace(/\u064B-\u065F/g, "")
    .replace(/[؟?!.،,;:"'()\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** كلمات دلالية للسؤال (بلا أدوات استفهام، مع الحفاظ على "ال") */
export function keywords(q: string): string[] {
  const n = normalizeAr(q).replace(/[؟?!.،,;:"'()\[\]{}]/g, " ");
  return n
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w) && !STOP.has(normalizeAr(stripAl(w))))
    .slice(0, 8);
}

const bare = (w: string): string => normalizeAr(stripAl(w)).toLowerCase();

/** شحال من كلمة من السؤال موجودة في النص */
export function relevance(text: string, kws: string[]): number {
  if (!kws.length) return 0;
  const t = " " + normalizeAr(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  let hit = 0;
  for (const k of kws) {
    const b = bare(k);
    if (b.length > 2 && t.includes(" " + b)) hit += 1;
  }
  return hit;
}

/** عبارة البحث لويكيبيديا: بلا أدوات، مع "ال" */
function wikiTerm(q: string): string {
  const kws = keywords(q).filter((w) => !/^\d+$/.test(w));
  const base = kws.length ? kws : normalizeAr(q).split(/\s+/).filter((w) => w.length > 2 && !/^\d+$/.test(w));
  return base.slice(0, 6).join(" ");
}

/** كلمات لاتينية فقط — للمواقع التي لا تفهم العربية */
export function latinTokens(q: string): string {
  const lat = q
    .replace(/[\u0600-\u06FF]+/g, " ")
    .replace(/[^A-Za-z0-9+#.\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length > 1 && !STOP.has(w.toLowerCase()));
  return lat.slice(0, 10).join(" ");
}

/* ----------------------------- fetch utils ----------------------------- */

const API_UA = "NovaAI/1.1 (knowledge-sources; +https://nova-ai-omega-steel.vercel.app)";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

/** وكالة المستخدم: وصفية للمحركات (ويكيميديا كتحظر UA ديال المتصفح)، ومتصفح للصفحات */
async function get(url: string, ms = 4000, accept?: string, browser = false): Promise<string | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "user-agent": browser ? BROWSER_UA : API_UA,
        accept: accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "ar,fr;q=0.8,en;q=0.7",
      },
      cache: "no-store",
    });
    if (!r.ok) return null;
    return await r.text();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function getJson<T>(url: string, ms = 4000): Promise<T | null> {
  const txt = await get(url, ms, "application/json");
  if (!txt) return null;
  try {
    return JSON.parse(txt) as T;
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#34": '"', "#160": " ",
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h: string) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => safeChar(parseInt(d, 10)))
    .replace(/&([a-zA-Z#0-9]+);/g, (m, n: string) => ENTITIES[n] ?? m);
}

function safeChar(code: number): string {
  try {
    return String.fromCodePoint(code);
  } catch {
    return " ";
  }
}

export function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

/** HTML → نص مقروء (يحاول يقص المحتوى الرئيسي) */
export function htmlToText(html: string, max = 1400): string {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ");
  const art = /<article[\s\S]*?<\/article>/i.exec(s);
  if (art && art[0].length > 400) s = art[0];
  const paras = s.match(/<p[^>]*>[\s\S]*?<\/p>/gi);
  if (paras && paras.length >= 3) s = paras.join(" ");
  const txt = stripTags(s);
  return txt.length > max ? txt.slice(0, max) + "…" : txt;
}

/* ----------------------------- cache ----------------------------- */

type Entry = { at: number; hits: WebHit[] };
const CACHE = new Map<string, Entry>();
const CACHE_MS = 10 * 60 * 1000;

function cacheGet(k: string): WebHit[] | null {
  const e = CACHE.get(k);
  if (!e) return null;
  if (Date.now() - e.at > CACHE_MS) {
    CACHE.delete(k);
    return null;
  }
  return e.hits;
}

function cacheSet(k: string, hits: WebHit[]): void {
  if (CACHE.size > 300) CACHE.clear();
  CACHE.set(k, { at: Date.now(), hits });
}

/* ----------------------------- providers ----------------------------- */

function xmlItems(xml: string): string[] {
  return xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
}

function tag(block: string, name: string): string {
  const m = new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">", "i").exec(block);
  if (!m) return "";
  return decodeEntities(
    m[1]
      .replace(/^<!\[CDATA\[/, "")
      .replace(/\]\]>$/, "")
      .replace(/<!\[CDATA\[/g, "")
      .replace(/\]\]>/g, "")
  ).trim();
}

/** Google News RSS — يشتري أي موضوع جديد بأي لغة */
async function googleNews(q: string, ms = 3500): Promise<WebHit[]> {
  const ar = isArabic(q);
  const hl = ar ? "ar" : "en";
  const gl = ar ? "DZ" : "US";
  const ceid = ar ? "DZ:ar" : "US:en";
  const url =
    "https://news.google.com/rss/search?q=" +
    encodeURIComponent(q) +
    "&hl=" + hl + "&gl=" + gl + "&ceid=" + ceid;
  const xml = await get(url, ms, "application/rss+xml,application/xml,text/xml");
  if (!xml) return [];
  const out: WebHit[] = [];
  for (const it of xmlItems(xml).slice(0, 8)) {
    const title = stripTags(tag(it, "title"));
    const link = tag(it, "link");
    const pub = tag(it, "pubDate");
    const srcM = /<source[^>]*url="([^"]+)"/i.exec(it);
    const srcName = stripTags(tag(it, "source"));
    const desc = stripTags(tag(it, "description"));
    if (!title) continue;
    out.push({
      title,
      url: link,
      snippet: desc && desc !== title ? desc.slice(0, 220) : "",
      provider: "أخبار" + (srcName ? " · " + srcName : ""),
      date: pub ? pub.slice(0, 16) : undefined,
    });
    if (srcM && !out[out.length - 1].snippet) out[out.length - 1].snippet = "";
  }
  return out;
}

type WikiSearch = { query?: { search?: Array<{ title: string; snippet: string }> } };
type WikiSumm = { extract?: string; description?: string };

async function wikiSummary(lang: string, title: string, ms = 2600): Promise<string> {
  const d = await getJson<WikiSumm>(
    "https://" + lang + ".wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_")),
    ms
  );
  return d && d.extract ? d.extract : "";
}

/** Wikipedia — بحث + ملخص حقيقي للمقالة */
async function wikipedia(q: string, ms = 3800): Promise<WebHit[]> {
  const lang = isArabic(q) ? "ar" : "en";
  const term = wikiTerm(q) || q;
  const s = await getJson<WikiSearch>(
    "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srlimit=3&format=json&origin=*&srsearch=" +
      encodeURIComponent(term),
    ms
  );
  const res = s && s.query && s.query.search ? s.query.search : [];
  if (!res.length) return [];
  const kws = keywords(q);
  const need = Math.min(2, kws.length);
  const keep = res.filter((r) => {
    if (!kws.length) return true;
    return relevance(r.title + " " + r.snippet, kws) >= need;
  });
  const cand = keep.length ? keep : res.filter((r) => relevance(r.title, kws) >= 1);
  const phrase = bare(kws.join(" "));
  const score = (r: { title: string }): number => {
    const t = bare(r.title);
    let sc = relevance(r.title, kws) * 10;
    if (t === phrase) sc += 100;
    if (t.indexOf(phrase) >= 0) sc += 40;
    if (/^\(|توضيح|قائمة|قائمه/.test(r.title)) sc -= 15;
    return sc;
  };
  const use = cand.slice().sort((a, b) => score(b) - score(a)).slice(0, 3);
  if (!use.length) return [];
  const sum = use.length ? await wikiSummary(lang, use[0].title, 2400).catch((): string => "") : "";
  return use.map((r, i) => ({
    title: r.title,
    url: "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(r.title.replace(/ /g, "_")),
    snippet: (i === 0 && sum ? sum : stripTags(r.snippet)).slice(0, 420),
    provider: "ويكيبيديا",
  }));
}

type DDG = {
  Abstract?: string;
  AbstractText?: string;
  AbstractURL?: string;
  Heading?: string;
  RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
};

/** DuckDuckGo Instant Answer — تعريفات وكيانات */
async function ddgIA(q: string, ms = 3000): Promise<WebHit[]> {
  const d = await getJson<DDG>(
    "https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=0&q=" + encodeURIComponent(q),
    ms
  );
  if (!d) return [];
  const out: WebHit[] = [];
  if (d.AbstractText && d.AbstractURL) {
    out.push({
      title: d.Heading || q,
      url: d.AbstractURL,
      snippet: d.AbstractText.slice(0, 300),
      provider: "DuckDuckGo",
    });
  }
  for (const r of (d.RelatedTopics || []).slice(0, 3)) {
    if (r.Text && r.FirstURL) out.push({ title: r.Text.slice(0, 80), url: r.FirstURL, snippet: r.Text.slice(0, 200), provider: "DuckDuckGo" });
  }
  return out;
}

/** Marginalia — محتوى تقني/بحثي غير تجاري */
async function marginalia(q: string, ms = 3000): Promise<WebHit[]> {
  if (isArabic(q)) return [];
  const lat = latinTokens(q) || q;
  const html = await get("https://search.marginalia.nu/search?query=" + encodeURIComponent(lat), ms);
  if (!html) return [];
  const out: WebHit[] = [];
  const re = /<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]{3,120}?)<\/a>/gi;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((m = re.exec(html)) && out.length < 3) {
    const u = m[1];
    if (/marginalia\.nu|wikipedia\.org|creativecommons/i.test(u) || seen.has(u)) continue;
    seen.add(u);
    out.push({ title: stripTags(m[2]).slice(0, 90), url: u, snippet: "", provider: "Marginalia" });
  }
  return out;
}

type Tavily = { results?: Array<{ title: string; url: string; content: string; published_date?: string }> };

/** Tavily — اختياري، بحث بمستوى جوجل + محتوى مقروء */
async function tavily(q: string, ms = 4500): Promise<WebHit[]> {
  const key = env("TAVILY_API_KEY");
  if (!key) return [];
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: ctrl.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: key, query: q, search_depth: "basic", max_results: 5, include_answer: false }),
    });
    if (!r.ok) return [];
    const d = (await r.json()) as Tavily;
    return (d.results || []).map((x) => ({
      title: x.title,
      url: x.url,
      snippet: (x.content || "").slice(0, 320),
      provider: "Tavily",
      date: x.published_date ? x.published_date.slice(0, 10) : undefined,
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

async function firecrawl(q: string, ms = 4500): Promise<WebHit[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const key = env("FIRECRAWL_API_KEY");
    const r = await fetch("https://api.firecrawl.dev/v2/search", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        ...(key ? { authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({ query: q, limit: 5 }),
    });
    if (!r.ok) return [];
    const d = (await r.json()) as {
      data?: { web?: { url?: string; title?: string; description?: string }[] } | { url?: string; title?: string; description?: string }[];
      web?: { url?: string; title?: string; description?: string }[];
    };
    const arr = Array.isArray(d.data) ? d.data : d.data?.web ?? d.web ?? [];
    return arr
      .filter((x) => x?.url)
      .map((x) => ({
        title: String(x.title ?? "").slice(0, 180),
        url: String(x.url),
        snippet: String(x.description ?? "").replace(/\s+/g, " ").slice(0, 320),
        provider: "Firecrawl",
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

async function contextDev(q: string, ms = 4500): Promise<WebHit[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const key = env("CONTEXT_DEV_API_KEY");
    const r = await fetch("https://api.context.dev/v1/search", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        ...(key ? { authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({ query: q, limit: 5 }),
    });
    if (!r.ok) return [];
    const d = (await r.json()) as {
      results?: { url?: string; title?: string; description?: string; snippet?: string; published_at?: string | null }[];
    };
    return (d.results ?? [])
      .filter((x) => x?.url)
      .map((x) => ({
        title: String(x.title ?? "").slice(0, 180),
        url: String(x.url),
        snippet: String(x.description ?? x.snippet ?? "").replace(/\s+/g, " ").slice(0, 320),
        provider: "ContextDev",
        date: x.published_at ? String(x.published_at).slice(0, 10) : undefined,
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

/** SearXNG (اختياري): كيخدم غير إذا حطّيت SEARX_URL فـ البيئة — بلا كوطا، بلا مفتاح */
async function searx(q: string, ms = 4500): Promise<WebHit[]> {
  const base = env("SEARX_URL");
  if (!base) return [];
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const u = `${base.replace(/\/$/, "")}/search?q=${encodeURIComponent(q)}&format=json&safesearch=0`;
    const r = await fetch(u, { signal: ctrl.signal, headers: { "user-agent": "NovaAI/1.0" } });
    if (!r.ok) return [];
    const d = (await r.json()) as {
      results?: { title?: string; url?: string; content?: string; publishedDate?: string | null }[];
    };
    return (d.results ?? [])
      .filter((x) => x?.url)
      .slice(0, 8)
      .map((x) => ({
        title: String(x.title ?? "").slice(0, 180),
        url: String(x.url),
        snippet: String(x.content ?? "").replace(/\s+/g, " ").slice(0, 320),
        provider: "SearXNG",
        date: x.publishedDate ? String(x.publishedDate).slice(0, 10) : undefined,
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

/* ------------------------------------------------------------------ *
 * Vaaya Search — مصدر بحث ثاني (Tavily/Exa عبر بوابة مدفوعة 1¢/بحث)
 * كيتفعّل غير إلا كان VAAYA_API_KEY · كيتطبّق سقف تكلفة + سقف يومي
 * ------------------------------------------------------------------ */
const VAAYA_DAILY_MAX = Number(process.env.VAAYA_SEARCH_DAILY_MAX ?? "10");
let vaayaCalls = { day: "", n: 0 };

function vaayaQuotaOk(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (vaayaCalls.day !== today) vaayaCalls = { day: today, n: 0 };
  return vaayaCalls.n < VAAYA_DAILY_MAX;
}

type VaayaPayload = {
  ok?: boolean;
  charged_cents?: number;
  data?: {
    results?: { title?: string; url?: string; content?: string; score?: number; published_date?: string }[];
    answer?: string;
  };
  error?: string;
};

async function vaayaSearch(q: string, ms = 3800): Promise<WebHit[]> {
  const key = env("VAAYA_API_KEY");
  if (!key) return [];
  if (env("VAAYA_SEARCH") === "0") return [];
  if (!vaayaQuotaOk()) return [];

  // الافتراضي: tavily/search (1¢ · نتائج مرتبة للـ RAG) · بديل: exa/search
  const endpoint = (env("VAAYA_SEARCH_ENDPOINT") || "tavily/search").replace(/^\/+/, "");
  const fresh = /(اليوم|دابا|الآن|حاليا|news|أخبار|اخبار|سعر|price|today|2026|2025|نتيجة)/i.test(q);
  const body: Record<string, unknown> = {
    query: q,
    max_results: 6,
    include_answer: true,
    ...(fresh ? { topic: "news", time_range: "month" } : {}),
    max_cost_cents: 1, // 🛡️ سقف: أي زيادة كترفض قبل ما تتحاسب
  };

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    vaayaCalls.n += 1;
    const r = await fetch(`https://vaaya.ai/api/run/${endpoint}`, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": "nova-" + Math.abs(hashCode(q)).toString(36),
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) return [];
    const d = (await r.json()) as VaayaPayload;
    if (d?.ok === false || !d?.data) return [];

    const out: WebHit[] = [];
    for (const x of (d.data.results ?? []).slice(0, 6)) {
      if (!x?.url) continue;
      out.push({
        title: String(x.title ?? "").slice(0, 200),
        url: String(x.url),
        snippet: String(x.content ?? "").replace(/\s+/g, " ").slice(0, 320),
        provider: endpoint.startsWith("exa") ? "SearchB(exa)" : "SearchB(tavily)",
        date: x.published_date ? String(x.published_date).slice(0, 10) : undefined,
      });
    }
    // الجواب الملخّص: كنزيدوه كمصدر أول إلا ما كاينش نتائج
    const ans = (d.data.answer ?? "").trim();
    if (ans.length > 40 && out.length === 0) {
      out.push({ title: "خلاصة بحث", url: "https://vaaya.ai", snippet: ans.slice(0, 320), provider: "SearchB(answer)" });
    } else if (ans.length > 40 && out[0]) {
      out[0] = { ...out[0], snippet: (ans + " — " + out[0].snippet).slice(0, 340) };
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

/**
 * Bing News RSS — مصدر بحث «عادي» بلا مفتاح و خدام بالعربية و الإنجليزية.
 * كيرجّع نتائج جديدة مع عنوان + وصف + رابط حقيقي (كنستخرجوه من bing redirect).
 */
function realBingUrl(link: string): string {
  const m = /[?&]url=([^&]+)/.exec(link);
  if (!m) return link;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return link;
  }
}

async function bingNews(q: string, ms = 3500): Promise<WebHit[]> {
  const url =
    "https://www.bing.com/news/search?q=" + encodeURIComponent(q) + "&format=rss&count=12";
  const xml = await get(url, ms, "application/rss+xml,application/xml,text/xml");
  if (!xml) return [];
  const out: WebHit[] = [];
  for (const it of xmlItems(xml).slice(0, 10)) {
    const title = stripTags(tag(it, "title"));
    const link = realBingUrl(tag(it, "link"));
    const desc = stripTags(tag(it, "description"));
    const pub = tag(it, "pubDate");
    if (!title || !link) continue;
    out.push({
      title: title.slice(0, 200),
      url: link,
      snippet: desc && desc !== title ? desc.slice(0, 300) : "",
      provider: "BingNews",
      date: pub ? new Date(pub).toISOString().slice(0, 10) : undefined,
    });
  }
  return out;
}

/** Bing web RSS — بحث ويب عام بلا مفتاح (الأقوى مع اللغات اللاتينية) */
async function bingWeb(q: string, ms = 3500): Promise<WebHit[]> {
  const url =
    "https://www.bing.com/search?q=" + encodeURIComponent(q) + "&format=rss&count=10";
  const xml = await get(url, ms, "application/rss+xml,application/xml,text/xml");
  if (!xml) return [];
  const out: WebHit[] = [];
  for (const it of xmlItems(xml).slice(0, 10)) {
    const title = stripTags(tag(it, "title"));
    const link = realBingUrl(tag(it, "link"));
    const desc = stripTags(tag(it, "description"));
    if (!title || !link || !/^https?:/i.test(link)) continue;
    out.push({
      title: title.slice(0, 200),
      url: link,
      snippet: desc && desc !== title ? desc.slice(0, 300) : "",
      provider: "BingWeb",
    });
  }
  return out;
}

/** Wikidata — كيغطي الاستعلامات العربية اللي المحرّكات العامة كتضيع فيها */
async function wikidata(q: string, ms = 3000): Promise<WebHit[]> {
  const ar = isArabic(q);
  const lang = ar ? "ar" : "en";
  const url =
    "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&limit=4" +
    "&language=" + lang + "&uselang=" + lang +
    "&search=" + encodeURIComponent(q);
  const d = await getJson<{ search?: { id?: string; label?: string; description?: string }[] }>(url, ms);
  if (!d?.search?.length) return [];
  return d.search
    .filter((x) => x?.id)
    .slice(0, 4)
    .map((x) => ({
      title: `${x.label ?? x.id} — Wikidata`,
      url: `https://www.wikidata.org/wiki/${x.id}`,
      snippet: String(x.description ?? "").slice(0, 200),
      provider: "Wikidata",
    }));
}

/**
 * Jina Reader: كيقرا الصفحات اللي كيبلوكيوه لينا (Cloudflare، صفحات JS، CoinMarketCap...)
 * بلا مفتاح: 20 طلب/دقيقة · بمفتاح JINA_API_KEY: 500 طلب/دقيقة
 */
async function jinaRead(url: string, ms = 7000, max = 1600): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const key = env("JINA_API_KEY");
    const r = await fetch(`https://r.jina.ai/${url}`, {
      signal: ctrl.signal,
      headers: {
        "x-return-format": "text",
        ...(key ? { authorization: `Bearer ${key}` } : {}),
      },
    });
    if (!r.ok) return "";
    const txt = (await r.text()).replace(/\s+/g, " ").trim();
    return txt.length > 80 ? txt.slice(0, max) : "";
  } catch {
    return "";
  } finally {
    clearTimeout(t);
  }
}

/* ----------------------------- public API ----------------------------- */

export function dedupe(hits: WebHit[]): WebHit[] {
  const seen = new Set<string>();
  const out: WebHit[] = [];
  for (const h of hits) {
    const key = h.url ? h.url.split("#")[0] : h.title;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(h);
  }
  return out;
}

/** بحث ويب متعدد المحركات، بالتوازي، مع تفضيل المصادر المتخصصة */
export async function webSearch(rawQuery: string, budgetMs = 4500): Promise<WebHit[]> {
  const q = cleanQuery(rawQuery);
  if (q.length < 2) return [];
  const ck = "w:" + q;
  const cached = cacheGet(ck);
  if (cached) return cached;

  const tasks: Array<Promise<WebHit[]>> = [
    tavily(rawQuery, budgetMs),
    // بلا مفتاح — كيخدمو غير بالـ IP (مجانيين، بلا تسجيل)
    firecrawl(rawQuery, budgetMs),
    contextDev(rawQuery, budgetMs),
    searx(rawQuery, budgetMs),
    googleNews(rawQuery, budgetMs),
    wikipedia(rawQuery, budgetMs),
    ddgIA(rawQuery, Math.min(3000, budgetMs)),
  ];
  if (!isArabic(rawQuery)) tasks.push(marginalia(rawQuery, 2500));

  // 🆕 v28: مصدر بحث ثاني (مدفوع 1¢/بحث، بسقف) — كيتفعّل غير إلا كان VAAYA_API_KEY
  tasks.push(vaayaSearch(rawQuery, Math.min(budgetMs, 3800)));

  // 🆕 v27: مصادر بحث عامة إضافية (بلا مفتاح) — SEARCH_EXTRA=0 كيطفيها للقياس A/B
  if (env("SEARCH_EXTRA") !== "0") {
    tasks.push(bingNews(rawQuery, budgetMs));
    tasks.push(wikidata(rawQuery, budgetMs));
    if (!isArabic(rawQuery)) tasks.push(bingWeb(rawQuery, budgetMs));
  }

  const settled = await Promise.all(tasks);
  const merged = dedupe(settled.flat()).filter((h) => h.url);
  cacheSet(ck, merged);
  return merged;
}

/* ------------------------------------------------------------------ *
 * حصاد الأرقام — يقرا أعلى المصادر و ياخذ الجمل اللي فيها أرقام + وحدات
 * الهدف: «أسعار الذهب اليوم» ترجّع رقم حقيقي ماشي «ما لقيتش».
 * ------------------------------------------------------------------ */
const UNIT_RE = /(دج|دينار|DA\b|DZD|دولار|\$|يورو|€|%|غرام|جرام|كغ|كلغ|كم|مليون|مليار|نقطة|درجة|نسمة|برميل|أونصة|اوقية|أوقية)/;
const NUM_RE = /\d[\d.,\u00A0 ]{0,14}\d|\d/;

/** جمل مفيدة: رقم + وحدة، مرتبة حسب الصلة بالسؤال، بلا حشو تنقّل */
const NOISE_RE = /(★|مراجعات|App Store|Google Play|How high will|How low will|contracts|Cookies|cookie|تسجيل الدخول|اشترك|newsletter|subscribe)/i;

function factsFromText(txt: string, query = "", max = 3): string[] {
  if (!txt) return [];
  const clean = txt.replace(/\s+/g, " ").trim();
  const chunks = clean.split(/(?<=[.!؟?])\s+|\s[|•·]\s|\s-\s/);
  const qTok = (query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(
    (w) => !/^(في|من|على|عن|اليوم|شنو|واش|هي|هو|the|and|for|with|price|today)$/i.test(w),
  );
  const scored: { s: string; score: number }[] = [];
  const seen = new Set<string>();
  for (const c of chunks) {
    const s = c.trim();
    if (s.length < 8 || s.length > 200) continue;
    if (!NUM_RE.test(s) || !UNIT_RE.test(s)) continue;
    if (NOISE_RE.test(s)) continue;
    const k = s.replace(/\d/g, "#").slice(0, 40);
    if (seen.has(k)) continue;
    seen.add(k);
    const low = s.toLowerCase();
    let score = 0;
    for (const t of qTok) if (low.includes(t.toLowerCase())) score += 2;
    if (/(سعر|أسعار|price|rate|equals|=|يعادل)/i.test(s)) score += 2;
    if (/(دج|دينار|DZD|دولار|USD|€|يورو)/i.test(s)) score += 1;
    if (/\d[\d.,\u00A0 ]{2,}/.test(s)) score += 1;
    if (score <= 0) continue;
    // أسئلة السعر: خاصنا رقم ملتصق بعملة ولا معادلة تحويل — ماشي أي رقم
    if (/(سعر|أسعار|price|rate|بكم)/i.test(query)) {
      const priceShape = /([\d][\d.,\u00A0 ]{0,12}\s*(دج|دينار|DZD|USD|دولار|\$|€|يورو|BTC|أونصة))/i.test(s) ||
        /(=\s*[\d])/.test(s) ||
        /(سعر|price)/i.test(s);
      if (!priceShape) continue;
      if (/(How Much|How high|How low|Could|توقع|prediction|contracts)/i.test(s)) continue;
    }
    scored.push({ s, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((x) => x.s);
}

export type HarvestedFact = { url: string; index: number; facts: string[] };

export async function harvestNumbers(
  urls: string[],
  budgetMs = 3500,
  query = "",
  maxPages = 3,
): Promise<HarvestedFact[]> {
  // index = مركز الرابط فـ اللائحة الأصلية (+1) باش يتوافق مع ترقيم [n] ديال المصادر
  const targets = urls
    .map((u, i) => ({ u, i }))
    .filter((x) => x.u && /^https?:/i.test(x.u))
    .slice(0, maxPages);
  if (!targets.length) return [];
  const work = Promise.all(
    targets.map(async ({ u: url, i }) => {
      try {
        const txt = await readPage(url, budgetMs, 3000);
        return { url, index: i + 1, facts: factsFromText(txt, query) };
      } catch {
        return { url, index: i + 1, facts: [] as string[] };
      }
    }),
  );
  const res = await Promise.race([
    work,
    new Promise<HarvestedFact[]>((r) => setTimeout(() => r([]), budgetMs + 500)),
  ]);
  return (res ?? []).filter((x) => x.facts.length);
}

/** يقرا صفحة ويب ويرجع نصها */
export async function readPage(url: string, ms = 3000, max = 1200): Promise<string> {
  if (!/^https?:\/\//i.test(url)) return "";
  const ck = "p:" + url;
  const c = cacheGet(ck);
  if (c && c.length) return c[0].snippet;
  const html = await get(url, ms, undefined, true);
  if (!html) return jinaRead(url, 7000, max);
  const txt = htmlToText(html, max);
  // النص قصير بزاف (صفحة JS ولا حاجز) → نجرّبو Jina Reader
  if (txt.length < 240) {
    const alt = await jinaRead(url, 7000, max);
    if (alt.length > txt.length) {
      cacheSet(ck, [{ title: url, url, snippet: alt, provider: "jina" }]);
      return alt;
    }
  }
  if (txt.length > 80) cacheSet(ck, [{ title: url, url, snippet: txt, provider: "page" }]);
  return txt;
}

// ==================== أرقام حيّة مضمونة (بلا مفاتيح، بلا كارت) ====================
// صرف العملات · سعر الذهب العالمي · الكريبتو — كلهم APIs مجانية كترجّع JSON مباشرة.
export type LiveNumber = { label: string; value: string; url: string; asOf: string };

const GOLD_OZ_G = 31.1034768; // غرام فـ أونصة
const FX_URL = "https://open.er-api.com/v6/latest/USD";
const GOLD_URL = "https://api.gold-api.com/price/XAU";
const BTC_URLS = [
  "https://api.coinbase.com/v2/prices/BTC-USD/spot",
  "https://api.kraken.com/0/public/Ticker?pair=XBTUSD",
];
const ETH_URLS = ["https://api.coinbase.com/v2/prices/ETH-USD/spot"];

function arabicNum(n: number, d = 2): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

async function cryptoUsd(urls: string[], ms: number): Promise<number | null> {
  for (const u of urls) {
    const j = await getJson<Record<string, unknown>>(u, ms);
    if (!j) continue;
    const v =
      (j?.data as { amount?: string } | undefined)?.amount ??
      (j?.result as Record<string, { c?: string[] }> | undefined)?.XXBTZUSD?.c?.[0] ??
      (j?.result as Record<string, { c?: string[] }> | undefined)?.XETHZUSD?.c?.[0];
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

/** كيرجّع أرقام حيّة موثوقة على السؤال (صرف/ذهب/كريبتو) — [] إلا ما كانش السؤال على رقم مالي */
export async function liveNumbers(query = "", ms = 4000): Promise<LiveNumber[]> {
  const q = (query || "").toLowerCase();
  const wantsDzd = /دينار|dzd|جزائر|alger/.test(q);
  const wantsGold = /ذهب|gold|xau|عيار|قيراط|karat/.test(q);
  const wantsCrypto = /bitcoin|btc|بيتكوين|ethereum|(?<![a-z])eth(?![a-z])|إيثريوم|اثيريوم|crypto|عملة رقمية/.test(q);
  const wantsFx = /دولار|dollar|usd|يورو|euro|(?<![a-z])eur(?![a-z])|دينار|dzd|صرف|exchange|cours|سعر الصرف|جنيه|pound|دينار/.test(q);
  if (!wantsGold && !wantsCrypto && !wantsFx) return [];

  const out: LiveNumber[] = [];
  // 1) الصرف (أساس التحويل للدينار)
  let dzd: number | null = null;
  let eur: number | null = null;
  let fxAsOf = "";
  const fx = await getJson<{ rates?: Record<string, number>; time_last_update_utc?: string }>(FX_URL, ms);
  if (fx?.rates) {
    dzd = Number(fx.rates.DZD) || null;
    eur = Number(fx.rates.EUR) || null;
    fxAsOf = fx.time_last_update_utc ?? "";
  }

  const jobs: Promise<void>[] = [];

  if (wantsGold) {
    jobs.push(
      (async () => {
        const g = await getJson<{ price?: number; updatedAt?: string }>(GOLD_URL, ms);
        const oz = Number(g?.price);
        if (!Number.isFinite(oz) || oz <= 0) return;
        const gram24Usd = oz / GOLD_OZ_G;
        const asOf = (g?.updatedAt ?? "").replace("T", " ").replace("Z", " UTC");
        const parts = [`أونصة الذهب العالمية = ${arabicNum(oz)} USD`, `غرام عيار 24 = ${arabicNum(gram24Usd)} USD`];
        if (dzd) {
          parts.push(
            `غرام عيار 24 ≈ ${arabicNum(gram24Usd * dzd)} DZD`,
            `غرام عيار 22 ≈ ${arabicNum((gram24Usd * 22 * dzd) / 24)} DZD`,
            `غرام عيار 21 ≈ ${arabicNum((gram24Usd * 21 * dzd) / 24)} DZD`,
            `(بسعر صرف 1 USD = ${arabicNum(dzd, 3)} DZD)`,
          );
        }
        out.push({ label: "سعر الذهب العالمي (spot)", value: parts.join(" · "), url: GOLD_URL, asOf });
      })(),
    );
  }

  if (wantsCrypto) {
    jobs.push(
      (async () => {
        const btc = await cryptoUsd(BTC_URLS, ms);
        if (btc) {
          const line = dzd
            ? `1 BTC = ${arabicNum(btc)} USD ≈ ${arabicNum(btc * dzd)} DZD`
            : `1 BTC = ${arabicNum(btc)} USD`;
          out.push({ label: "بيتكوين (spot)", value: line, url: BTC_URLS[0], asOf: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC" });
        }
        const eth = await cryptoUsd(ETH_URLS, ms);
        if (eth) {
          const line = dzd ? `1 ETH = ${arabicNum(eth)} USD ≈ ${arabicNum(eth * dzd)} DZD` : `1 ETH = ${arabicNum(eth)} USD`;
          out.push({ label: "إيثيريوم (spot)", value: line, url: ETH_URLS[0], asOf: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC" });
        }
      })(),
    );
  }

  if (wantsFx && !wantsGold) {
    jobs.push(
      (async () => {
        if (dzd) {
          out.push({
            label: "سعر الصرف USD→DZD",
            value: `1 USD = ${arabicNum(dzd, 3)} DZD` + (eur ? ` · 1 EUR = ${arabicNum(dzd / eur, 3)} DZD` : ""),
            url: FX_URL,
            asOf: fxAsOf,
          });
        } else if (eur) {
          out.push({ label: "سعر الصرف USD→EUR", value: `1 USD = ${arabicNum(eur, 4)} EUR`, url: FX_URL, asOf: fxAsOf });
        }
      })(),
    );
  }

  await Promise.all(jobs);
  return out.slice(0, 4);
}
