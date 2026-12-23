/* nova sources.ts — إنترنت حقيقي: أخبار + ويكيبيديا + 20 مصدر متخصص (بلا مفاتيح) */
type Hit = { title: string; snippet: string; url?: string; meta?: string };
type Group = { label: string; field: string; items: Hit[] };

const g = globalThis as unknown as { process?: { env?: Record<string, string | undefined> } };
const ENV = (k: string): string | undefined => {
  const v = g.process && g.process.env ? g.process.env[k] : undefined;
  return v ? v : undefined;
};
const UA = "NovaAI/1.1 (knowledge-sources; +https://nova-ai-omega-steel.vercel.app)";
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";
const DIA = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

const norm = (s: string): string =>
  s.replace(DIA, "").replace(/[\u0623\u0625\u0622]/g, "\u0627").replace(/\u0649/g, "\u064A").replace(/\u0629/g, "\u0647").replace(/\u0640/g, "").replace(/\s+/g, " ").trim();
const bare = (s: string): string => norm(s).toLowerCase().replace(/(^|\s)\u0627\u0644(?=[\u0621-\u064A]{2,})/g, "$1");
const ar = (s: string): boolean => /[\u0600-\u06FF]/.test(s);
const cut = (s: string, n: number): string => ((s || "").replace(/\s+/g, " ").trim().slice(0, n) || "");
const lat = (s: string): string =>
  s.replace(/[\u0600-\u06FF]+/g, " ").replace(/[^A-Za-z0-9+#.\-\s]/g, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 8).join(" ");

const STOP = new Set(
  "شنو واش شكون فين كيفاش علاش قداش ولا راهي تاع لي ليها هو هي على في من عن الى إلى مع هاد هذا هذه هاذي ذي باش كي كيما درك عطيني أعطيني معلومات قولي خبرني اشرح حاب نبغي بغيت نعرف حدثني أعرف كاين".split(" ")
);
const STOP2 = new Set("what is are the a an of in on how why when where which who and or to for my me i you it this that tell give show please about".split(" "));

/** كلمات دلالية: بلا أدوات، مع الحفاظ على "ال" */
const kws = (q: string): string[] =>
  norm(q)
    .replace(/[؟?!.،,;:"'()\[\]{}]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w) && !STOP2.has(w.toLowerCase()))
    .slice(0, 8);

const relevance = (text: string, ks: string[]): number => {
  const t = " " + bare(text).replace(/[^\p{L}\p{N}]+/gu, " ") + " ";
  let n = 0;
  for (const k of ks) {
    const b = bare(k);
    if (b.length > 2 && t.includes(" " + b)) n += 1;
  }
  return n;
};

const ent = (s: string): string =>
  s.replace(/&#x([0-9a-fA-F]+);/g, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ");
const strip = (h: string): string => ent(h.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

async function req(url: string, ms = 4500, browser = false): Promise<string | null> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, {
      signal: c.signal,
      headers: { "user-agent": browser ? BROWSER : UA, accept: "application/json,text/html,application/xml;q=0.9,*/*;q=0.8", "accept-language": "ar,fr;q=0.8,en;q=0.7" },
      cache: "no-store",
    });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}
async function jget<T>(url: string, ms = 4500): Promise<T | null> {
  const t = await req(url, ms);
  if (!t) return null;
  try {
    return JSON.parse(t) as T;
  } catch {
    return null;
  }
}

const CACHE = new Map<string, { at: number; v: Hit[] }>();
const cacheGet = (k: string): Hit[] | null => {
  const e = CACHE.get(k);
  return e && Date.now() - e.at < 600000 ? e.v : null;
};
const cacheSet = (k: string, v: Hit[]): void => {
  if (CACHE.size > 300) CACHE.clear();
  CACHE.set(k, { at: Date.now(), v });
};

/* ============================ الويب العام ============================ */

const tag = (b: string, n: string): string => {
  const m = new RegExp("<" + n + "[^>]*>([\\s\\S]*?)</" + n + ">", "i").exec(b);
  return m ? ent(m[1].replace(/<!\[CDATA\[|\]\]>/g, "")).trim() : "";
};

/** Google News RSS — أخبار وأسعار ورياضة وأحداث، بأي لغة */
async function news(q: string): Promise<Hit[]> {
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 6) {
    const k = kws(q).slice(0, 6).join(" ");
    if (k.length > 5) q = k;
  }
  const a = ar(q);
  const xml = await req(
    "https://news.google.com/rss/search?q=" + encodeURIComponent(q) + (a ? "&hl=ar&gl=DZ&ceid=DZ:ar" : "&hl=en&gl=US&ceid=US:en"),
    4000
  );
  if (!xml) return [];
  const timeSensitive = /(الآن|الان|اليوم|هاد|هذا الأسبوع|الأخير|الاخير|آخر|اخر|حالياً|حاليا|سعر|أسعار|اسعار|نتيجة|مباراة|ماتش|دُروك|دروك|new|latest|today|now|price|score)/i.test(q);
  type Row = Hit & { age: number | null };
  let rows: Row[] = (xml.match(/<item>[\s\S]*?<\/item>/gi) || []).slice(0, 10).map((it) => {
    const t = strip(tag(it, "title"));
    const src = strip(tag(it, "source"));
    const d = strip(tag(it, "description"));
    const raw = tag(it, "pubDate");
    const ts = raw ? Date.parse(raw) : NaN;
    const age = isNaN(ts) ? null : Math.max(0, Math.floor((Date.now() - ts) / 86400000));
    return { title: cut(t, 120), snippet: cut(d && d !== t ? d : t, 220), url: tag(it, "link"), meta: "", age };
  }).filter((h) => h.title);

  if (timeSensitive) {
    const fresh = rows.filter((r) => r.age !== null && r.age <= 60);
    if (fresh.length) rows = fresh;
  }
  rows.sort((a, b) => (a.age === null ? 99999 : a.age) - (b.age === null ? 99999 : b.age));

  // إذا السؤال على حاجة جديدة وكل الأخبار قديمة (>400 يوم): ما نلوّثوش الجواب، نقولو بصراحة
  if (timeSensitive && rows.length && rows.every((r) => r.age !== null && r.age > 400)) {
    const newest = rows[0];
    const d = newest.age === null ? "" : "قبل " + newest.age + " يوم";
    return [{
      title: "ما لقيناش أخبار جديدة على «" + cut(q, 60) + "»",
      snippet: "آخر خبر متوفر فـ Google News قديم (" + d + "): " + cut(newest.title, 90) + " — ما تتّكزش عليه كخبر حالي.",
      url: newest.url,
      meta: "أخبار · ماكاينش جديد",
    }];
  }

  return rows.slice(0, 6).map((r) => {
    const stamp = r.age === null ? "" : r.age === 0 ? " · اليوم" : " · قبل " + r.age + " يوم";
    const warn = r.age !== null && r.age > 60 ? "⚠️ خبر قديم" : "";
    return { title: r.title, snippet: r.snippet, url: r.url, meta: "أخبار" + stamp + (warn ? " · " + warn : "") };
  });
}

/** ويكيبيديا — بحث + ملخص + فلترة ملاءمة */
async function wiki(q: string): Promise<Hit[]> {
  const lang = ar(q) ? "ar" : "en";
  const ks = kws(q);
  const term = ks.filter((w) => !/^\d+$/.test(w)).slice(0, 6).join(" ") || q;
  const d = await jget<{ query?: { search?: Array<{ title: string; snippet: string }> } }>(
    "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srlimit=4&format=json&srsearch=" + encodeURIComponent(term)
  );
  let res = (d && d.query && d.query.search) || [];
  const need = Math.min(2, ks.length);
  const pickRelevant = (rows: Array<{ title: string; snippet: string }>): Array<{ title: string; snippet: string }> => {
    const kept = rows.filter((r) => relevance(r.title + " " + r.snippet, ks) >= need);
    if (kept.length) return kept.slice(0, 3);
    return rows.filter((r) => relevance(r.title, ks) >= 1).slice(0, 3);
  };
  res = pickRelevant(res);
  if (!res.length) {
    // محاولة ثانية: آخر كلمتين (عادةً الاسم/الموضوع)
    const tail = ks.slice(-2).join(" ");
    if (tail.length > 2) {
      const d2 = await jget<{ query?: { search?: Array<{ title: string; snippet: string }> } }>(
        "https://" + lang + ".wikipedia.org/w/api.php?action=query&list=search&srlimit=4&format=json&srsearch=" + encodeURIComponent(tail)
      );
      res = pickRelevant((d2 && d2.query && d2.query.search) || []);
    }
  }
  if (!res.length) return [];
  const phrase = bare(ks.join(" "));
  res = res.slice().sort((x, y) => {
    const sc = (t: string): number => {
      const b = bare(t);
      return (b === phrase ? 100 : 0) + (b.includes(phrase) ? 40 : 0) + relevance(t, ks) * 10 - (/توضيح|قائمة/.test(t) ? 15 : 0);
    };
    return sc(y.title) - sc(x.title);
  });
  const s = await jget<{ extract?: string }>(
    "https://" + lang + ".wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(res[0].title.replace(/ /g, "_")),
    2600
  );
  return res.map((r, i) => ({
    title: r.title,
    snippet: cut(i === 0 && s && s.extract ? s.extract : strip(r.snippet), 400),
    url: "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(r.title.replace(/ /g, "_")),
    meta: "ويكيبيديا",
  }));
}

/** DuckDuckGo Instant Answer */
async function ddg(q: string): Promise<Hit[]> {
  const d = await jget<{ AbstractText?: string; AbstractURL?: string; Heading?: string }>(
    "https://api.duckduckgo.com/?format=json&no_html=1&q=" + encodeURIComponent(q),
    3000
  );
  return d && d.AbstractText && d.AbstractURL ? [{ title: d.Heading || q, snippet: cut(d.AbstractText, 280), url: d.AbstractURL, meta: "DuckDuckGo" }] : [];
}

/** Tavily (اختياري بمفتاح) — بحث بمستوى جوجل */
async function tavily(q: string): Promise<Hit[]> {
  const key = ENV("TAVILY_API_KEY");
  if (!key) return [];
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 4500);
  try {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: c.signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: key, query: q, search_depth: "basic", max_results: 5 }),
    });
    if (!r.ok) return [];
    const d = (await r.json()) as { results?: Array<{ title: string; url: string; content: string }> };
    return (d.results || []).map((x) => ({ title: cut(x.title, 120), snippet: cut(x.content, 300), url: x.url, meta: "Tavily" }));
  } catch {
    return [];
  } finally {
    clearTimeout(t);
  }
}

/* ======================= مصادر متخصصة (بلا مفاتيح) ======================= */

const dropTok = (s: string, drops: string[]): string => {
  const set = new Set(drops.map((d) => norm(d.toLowerCase())));
  return s.replace(/[؟?!.،,;]/g, " ").split(/\s+/).filter((t) => t && norm(t.toLowerCase()).length > 1 && !set.has(norm(t.toLowerCase()))).join(" ").trim();
};

/** مرشحات المكان: الجملة كاملة، ثم آخر 3، 2، 1 كلمات */
const cands = (s: string): string[] => {
  const w = s.split(/\s+/).filter(Boolean);
  const out = [s];
  if (w.length > 3) out.push(w.slice(-3).join(" "));
  if (w.length > 2) out.push(w.slice(-2).join(" "));
  if (w.length > 1) out.push(w.slice(-1).join(" "));
  return Array.from(new Set(out.map((x) => x.trim()))).filter((x) => x.length >= 2).slice(0, 3);
};

/** سقف زمني لأي وعد (يرجع [] إذا تأخر) */
const within = <T>(p: Promise<T>, ms: number, fb: T): Promise<T> =>
  Promise.race([p.catch(() => fb), new Promise<T>((res) => setTimeout(() => res(fb), ms))]);

async function meteo(q: string): Promise<Hit[]> {
  const place = dropTok(q, ["الطقس", "طقس", "جو", "الجو", "weather", "forecast", "اليوم", "الآن", "الان", "today", "now", "غدا", "غدوة", "في", "فـ", "ف", "ب", "على", "من", "درجة", "حرارة", "كيفاش", "كيف", "واش", "هاد", "هذا", "هذه", "الصباح", "صباح", "الليلة", "ليلة", "حالة", "درك"]);
  if (place.length < 2) return [];
  let p: { name: string; latitude: number; longitude: number; country?: string } | null = null;
  for (const c of cands(place)) {
    const gq = await jget<{ results?: Array<{ name: string; latitude: number; longitude: number; country?: string }> }>(
      "https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&format=json&name=" + encodeURIComponent(c),
      3000
    );
    if (gq && gq.results && gq.results[0]) {
      p = gq.results[0];
      break;
    }
  }
  if (!p) return [];
  const f = await jget<{
    current?: Record<string, number | string>;
    daily?: { time?: string[]; temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[] };
  }>(
    "https://api.open-meteo.com/v1/forecast?current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto&latitude=" + p.latitude + "&longitude=" + p.longitude
  );
  const c = (f && f.current) || {};
  const dly = (f && f.daily) || {};
  const code = Number(c.weather_code ?? -1);
  const desc = code === 0 ? "صافي" : code <= 3 ? "قليل السحب" : code <= 48 ? "غائم" : code <= 67 ? "مطر" : code <= 77 ? "ثلج" : "زخات";
  const dd = (dly || {}) as { time?: string[]; temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[] };
  const dayName = ["اليوم", "غداً", "بعد غد"];
  const dayBits: string[] = [];
  for (let i = 1; i < 3; i++) {
    const mx = (dd.temperature_2m_max || [])[i];
    const mn = (dd.temperature_2m_min || [])[i];
    if (mx === undefined) continue;
    const pp = (dd.precipitation_probability_max || [])[i];
    const dt = (dd.time || [])[i] || "";
    dayBits.push(dayName[i] + (dt ? " (" + dt.slice(5) + ")" : "") + ": " + mx + "° / " + (mn === undefined ? "?" : mn) + "°" + (pp !== undefined ? " · مطر " + pp + "%" : ""));
  }
  const bits = [
    c.temperature_2m !== undefined ? "الحرارة دُروك " + c.temperature_2m + "°C" : "",
    c.apparent_temperature !== undefined ? "محسوسة " + c.apparent_temperature + "°C" : "",
    code >= 0 ? desc : "",
    c.wind_speed_10m !== undefined ? "ريح " + c.wind_speed_10m + " km/h" : "",
    c.relative_humidity_2m !== undefined ? "رطوبة " + c.relative_humidity_2m + "%" : "",
    dd.temperature_2m_max ? "اليوم " + dd.temperature_2m_max[0] + "° / " + (dd.temperature_2m_min || [])[0] + "°" : "",
    ...dayBits,
  ].filter(Boolean);
  return [{ title: "الطقس في " + p.name + (p.country ? " (" + p.country + ")" : ""), snippet: bits.join(" · "), url: "https://open-meteo.com", meta: "Open-Meteo" }];
}

async function osm(q: string): Promise<Hit[]> {
  const place = dropTok(q, ["فين", "وين", "كاين", "كاينة", "كاينه", "مكان", "عنوان", "خريطة", "موقع", "where", "location", "address", "map", "near", "في", "فـ", "ف", "من", "هل", "توجد", "يوجد", "بالضبط", "تقع", "موجودة", "أين", "اين"]);
  if (place.length < 3) return [];
  let r: Array<{ display_name?: string; lat?: string; lon?: string; type?: string }> | null = null;
  for (const c of cands(place)) {
    const rr = await jget<Array<{ display_name?: string; lat?: string; lon?: string; type?: string }>>(
      "https://nominatim.openstreetmap.org/search?format=json&limit=3&accept-language=ar&q=" + encodeURIComponent(c),
      3500
    );
    if (rr && rr.length) {
      r = rr;
      break;
    }
  }
  return (r || []).slice(0, 3).map((x) => ({ title: cut((x.display_name || place).split(",").slice(0, 2).join(","), 110), snippet: (x.type || "") + " · " + (x.lat || "") + ", " + (x.lon || ""), url: "https://www.openstreetmap.org/?mlat=" + (x.lat || "") + "&mlon=" + (x.lon || ""), meta: "OpenStreetMap" }));
}

async function pubmed(l: string): Promise<Hit[]> {
  if (!l) return [];
  const s = await jget<{ esearchresult?: { idlist?: string[] } }>("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmax=3&retmode=json&term=" + encodeURIComponent(l + " review"));
  const ids = (s && s.esearchresult && s.esearchresult.idlist) || [];
  if (!ids.length) return [];
  const sm = await jget<{ result?: Record<string, { title?: string; source?: string; pubdate?: string }> }>("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=" + ids.join(","));
  const res = (sm && sm.result) || {};
  const out: Hit[] = [];
  for (const id of ids) {
    const r = res[id];
    if (r && r.title) out.push({ title: cut(r.title, 130), snippet: (r.source || "") + " · " + (r.pubdate || ""), url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/", meta: "PubMed" });
  }
  return out;
}

async function papers(l: string): Promise<Hit[]> {
  if (!l) return [];
  const [x, c] = await Promise.all([
    req("http://export.arxiv.org/api/query?max_results=2&sortBy=relevance&search_query=all:" + encodeURIComponent(l)),
    jget<{ message?: { items?: Array<{ title?: string[]; DOI?: string; "container-title"?: string[]; issued?: { "date-parts"?: number[][] } }> } }>("https://api.crossref.org/works?rows=2&query=" + encodeURIComponent(l)),
  ]);
  const out: Hit[] = [];
  for (const e of (x || "").match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    const t = (/<title>([\s\S]*?)<\/title>/.exec(e) || [])[1] || "";
    const i = (/<id>([\s\S]*?)<\/id>/.exec(e) || [])[1] || "";
    const s = (/<summary>([\s\S]*?)<\/summary>/.exec(e) || [])[1] || "";
    out.push({ title: cut(t.replace(/\s+/g, " "), 130), snippet: cut(s.replace(/\s+/g, " "), 220), url: i.trim(), meta: "arXiv" });
  }
  for (const it of ((c && c.message && c.message.items) || []).slice(0, 2)) {
    const y = it.issued && it.issued["date-parts"] && it.issued["date-parts"][0] ? it.issued["date-parts"][0][0] : "";
    out.push({ title: cut((it.title && it.title[0]) || "", 130), snippet: ((it["container-title"] && it["container-title"][0]) || "Crossref") + (y ? " · " + y : ""), url: it.DOI ? "https://doi.org/" + it.DOI : undefined, meta: "Crossref" });
  }
  return out;
}

async function code(l: string): Promise<Hit[]> {
  if (!l) return [];
  const [s, g, n] = await Promise.all([
    jget<{ items?: Array<{ title?: string; link?: string; score?: number; is_answered?: boolean }> }>("https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&site=stackoverflow&pagesize=2&q=" + encodeURIComponent(l)),
    jget<{ items?: Array<{ full_name?: string; html_url?: string; description?: string; stargazers_count?: number }> }>("https://api.github.com/search/repositories?per_page=1&sort=stars&q=" + encodeURIComponent(l)),
    jget<{ objects?: Array<{ package?: { name?: string; description?: string; version?: string } }> }>("https://registry.npmjs.org/-/v1/search?size=1&text=" + encodeURIComponent(l)),
  ]);
  const out: Hit[] = [];
  for (const i of (s && s.items) || []) out.push({ title: cut((i.title || "").replace(/&quot;/g, '"'), 120), snippet: "Stack Overflow · " + (i.score ?? 0) + " نقطة" + (i.is_answered ? " · فيه جواب" : ""), url: i.link, meta: "Stack Overflow" });
  for (const i of (g && g.items) || []) out.push({ title: (i.full_name || "") + " ★" + (i.stargazers_count ?? 0), snippet: cut(i.description || "", 150), url: i.html_url, meta: "GitHub" });
  for (const i of (n && n.objects) || []) if (i.package) out.push({ title: i.package.name + " v" + (i.package.version || ""), snippet: cut(i.package.description || "", 150), url: "https://www.npmjs.com/package/" + i.package.name, meta: "npm" });
  return out;
}

async function crypto(q: string): Promise<Hit[]> {
  const map: Array<[string, string]> = [["بيتكوين|bitcoin|btc", "bitcoin"], ["ايثيريوم|ethereum|eth", "ethereum"], ["سولانا|solana", "solana"], ["دوج|dogecoin", "dogecoin"], ["ريبل|xrp", "ripple"]];
  let id = "bitcoin";
  for (const [k, v] of map) if (new RegExp(k, "i").test(norm(q))) { id = v; break; }
  const d = await jget<Array<{ name?: string; symbol?: string; current_price?: number; price_change_percentage_24h?: number }>>("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=1&ids=" + id);
  const c = d && d[0];
  return c ? [{ title: (c.name || id) + " (" + (c.symbol || "").toUpperCase() + ")", snippet: "السعر " + (c.current_price ?? "?") + " $ · تغير 24س " + (c.price_change_percentage_24h ?? 0).toFixed(2) + "%", url: "https://www.coingecko.com/en/coins/" + id, meta: "CoinGecko" }] : [];
}

async function metal(q: string): Promise<Hit[]> {
  const isGold = /ذهب|gold|xau/i.test(norm(q));
  const isSilver = /فضة|فضه|silver|xag/i.test(norm(q));
  if (!isGold && !isSilver) return [];
  const d = await jget<{ name?: string; price?: number }>("https://api.gold-api.com/price/" + (isSilver ? "XAG" : "XAU"));
  return d && d.price !== undefined ? [{ title: (d.name || "") + " (أونصة)", snippet: "السعر " + d.price.toFixed(2) + " $", url: "https://gold-api.com", meta: "gold-api" }] : [];
}

async function fx(q: string): Promise<Hit[]> {
  const codes: Array<[string, string]> = [["دولار|usd|dollar", "USD"], ["يورو|eur|euro", "EUR"], ["دينار|dzd", "DZD"], ["درهم|mad", "MAD"], ["ريال|sar", "SAR"], ["جنيه|egp|gbp|pound", "EGP"], ["ليرة|try", "TRY"]];
  let base = "USD";
  for (const [k, v] of codes) if (new RegExp(k, "i").test(norm(q))) { base = v; break; }
  const d = await jget<{ rates?: Record<string, number>; time_last_update_utc?: string }>("https://open.er-api.com/v6/latest/" + base);
  if (!d || !d.rates) return [];
  const want = ["DZD", "EUR", "USD", "GBP", "TND", "MAD", "SAR", "AED", "EGP", "TRY"].filter((c) => c !== base).slice(0, 6);
  return [{ title: "أسعار الصرف مقابل " + base, snippet: want.map((c) => c + " " + (d.rates && d.rates[c] !== undefined ? (d.rates[c] as number).toFixed(4) : "?")).join(" · ") + (d.time_last_update_utc ? " · تحديث " + d.time_last_update_utc.slice(0, 16) : ""), url: "https://www.exchangerate-api.com", meta: "exchangerate-api" }];
}

const AR_COUNTRY: Array<[RegExp, string]> = [
  [/الجزائر|جزائر|algeria|dz\b/i, "DZA"],
  [/المغرب|مغرب|morocco|ma\b/i, "MAR"],
  [/مصر|egypt|eg\b/i, "EGY"],
  [/تونس|tunisia|tn\b/i, "TUN"],
  [/السعودية|سعودية|saudi|sa\b/i, "SAU"],
  [/الإمارات|الامارات|emirates|uae|ae\b/i, "ARE"],
  [/قطر|qatar|qa\b/i, "QAT"],
  [/الكويت|kuwait|kw\b/i, "KWT"],
  [/ليبيا|libya|ly\b/i, "LBY"],
  [/موريتانيا|mauritania|mr\b/i, "MRT"],
  [/فرنسا|france|fr\b/i, "FRA"],
  [/تركيا|turkey|türkiye|tr\b/i, "TUR"],
  [/أمريكا|امريكا|الولايات المتحدة|usa|us\b/i, "USA"],
];

async function worldbank(l: string, q = ""): Promise<Hit[]> {
  if (!l && !q) return [];
  const rec: Record<string, string> = { DZ: "DZA", DZA: "DZA", EG: "EGY", MA: "MAR", TN: "TUN", SA: "SAU", US: "USA", FR: "FRA", TR: "TUR", AE: "ARE" };
  const m = /(?:^|\s)([A-Za-z]{2,3})(?:\s|$)/.exec(l);
  let c = m ? rec[m[1].toUpperCase()] || m[1].toUpperCase() : "";
  if (!c) {
    const hit = AR_COUNTRY.find(([re]) => re.test(q));
    c = hit ? hit[1] : "DZA";
  }
  type WB = [unknown, Array<{ date?: string; value?: number | null }>];
  const [a, b] = await Promise.all([
    jget<WB>("https://api.worldbank.org/v2/country/" + c + "/indicator/NY.GDP.MKTP.CD?format=json&per_page=2&mrnev=1"),
    jget<WB>("https://api.worldbank.org/v2/country/" + c + "/indicator/SP.POP.TOTL?format=json&per_page=2&mrnev=1"),
  ]);
  const pv = (x: WB | null): { v?: number; y?: string } => (x && Array.isArray(x[1]) && x[1][0] ? { v: x[1][0].value ?? undefined, y: x[1][0].date } : {});
  const gd = pv(a);
  const po = pv(b);
  const bits = [gd.v ? "الناتج المحلي " + Math.round(gd.v / 1e9) + " مليار $ (" + gd.y + ")" : "", po.v ? "السكان " + po.v.toLocaleString("en-US") + " (" + po.y + ")" : ""].filter(Boolean);
  return bits.length ? [{ title: "إحصائيات " + c, snippet: bits.join(" · "), url: "https://data.worldbank.org/country/" + c, meta: "World Bank" }] : [];
}

async function books(q: string): Promise<Hit[]> {
  const d = await jget<{ docs?: Array<{ title?: string; author_name?: string[]; first_publish_year?: number; key?: string }> }>("https://openlibrary.org/search.json?limit=3&fields=title,author_name,first_publish_year,key&q=" + encodeURIComponent(cut(q, 80)));
  return ((d && d.docs) || []).slice(0, 3).map((x) => ({ title: cut(x.title || "", 110), snippet: ((x.author_name || []).slice(0, 2).join(", ") || "") + (x.first_publish_year ? " · " + x.first_publish_year : ""), url: x.key ? "https://openlibrary.org" + x.key : "https://openlibrary.org", meta: "Open Library" }));
}

async function quran(q: string): Promise<Hit[]> {
  const DROP = new Set(["شنو", "واش", "ايات", "آيات", "ايه", "آية", "اية", "القران", "القرآن", "قران", "قرآن", "الكريم", "تفسير", "على", "في", "من", "عن", "الى", "إلى", "سوره", "سورة", "الايات", "الآيات", "ذكر", "ورد"]);
  const words: string[] = [];
  for (const tok of norm(q).split(/\s+/)) {
    let t = tok.replace(/[^\u0621-\u064A]/g, "");
    if (t.length > 3 && /^[وف]/.test(t)) t = t.slice(1);
    if (t.length < 3 || DROP.has(t)) continue;
    words.push(t);
    if (words.length >= 2) break;
  }
  const term = words.join(" ");
  if (!term) return [];
  const d = await jget<{ data?: { matches?: Array<{ text?: string; numberInSurah?: number; surah?: { name?: string; number?: number } }> } }>("https://api.alquran.cloud/v1/search/" + encodeURIComponent(term) + "/all/ar", 6000);
  const ms = (d && d.data && d.data.matches) || [];
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const a of ms) {
    const k = String((a.surah && a.surah.number) || 0) + ":" + String(a.numberInSurah || 0);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ title: ((a.surah && a.surah.name) || "") + " — الآية " + (a.numberInSurah ?? ""), snippet: cut(a.text || "", 220), url: "https://quran.com/" + ((a.surah && a.surah.number) || 1) + "/" + (a.numberInSurah ?? 1), meta: "alquran.cloud" });
    if (out.length >= 3) break;
  }
  return out;
}

async function prayer(q: string): Promise<Hit[]> {
  const place = dropTok(q, ["مواقيت", "الصلاة", "صلاه", "صلاة", "الاذان", "الأذان", "اذان", "أذان", "prayer", "salah", "times", "وقت", "الوقت", "الفجر", "فجر", "الظهر", "ظهر", "العصر", "عصر", "المغرب", "مغرب", "العشاء", "عشاء", "الجمعة", "جمعة", "اليوم", "دُروك", "دروك", "الآن", "الان", "في", "فـ", "ف", "ب", "على", "من", "هل", "شحال", "واش", "قداش"]) || "Setif";
  const countryHit = AR_COUNTRY.find(([re]) => re.test(q));
  const countryName = countryHit ? countryHit[1] : "DZA";
  let d = await jget<{ data?: { timings?: Record<string, string>; date?: { readable?: string } } }>(
    "https://api.aladhan.com/v1/timingsByCity?city=" + encodeURIComponent(place) + "&country=" + countryName + "&method=3"
  );
  if (!(d && d.data && d.data.timings)) {
    // احتياط: نحوّل المدينة لإحداثيات (Open-Meteo) ونطلب بخط العرض/الطول
    for (const ccity of cands(place)) {
      const gq = await jget<{ results?: Array<{ latitude: number; longitude: number }> }>(
        "https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&format=json&name=" + encodeURIComponent(ccity),
        2500
      );
      const g = gq && gq.results && gq.results[0];
      if (g) {
        d = await jget<{ data?: { timings?: Record<string, string>; date?: { readable?: string } } }>(
          "https://api.aladhan.com/v1/timings?latitude=" + g.latitude + "&longitude=" + g.longitude + "&method=3"
        );
        if (d && d.data && d.data.timings) break;
      }
    }
  }
  const t = d && d.data && d.data.timings;
  return t ? [{ title: "مواقيت الصلاة — " + place, snippet: ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"].map((k) => k + " " + (t[k] || "?")).join(" · "), url: "https://aladhan.com/prayer-times-api", meta: "Aladhan" }] : [];
}

async function dict(l: string): Promise<Hit[]> {
  const w = l.split(" ").filter((x) => /^[a-zA-Z-]{3,}$/.test(x))[0];
  if (!w) return [];
  const d = await jget<Array<{ word?: string; phonetic?: string; meanings?: Array<{ definitions?: Array<{ definition?: string }> }> }>>("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(w));
  const e = d && d[0];
  const def = e && e.meanings && e.meanings[0] && e.meanings[0].definitions && e.meanings[0].definitions[0];
  return e ? [{ title: (e.word || w) + (e.phonetic ? " " + e.phonetic : ""), snippet: cut((def && def.definition) || "", 240), url: "https://api.dictionaryapi.dev", meta: "dictionaryapi.dev" }] : [];
}

async function hn(l: string): Promise<Hit[]> {
  if (!l) return [];
  const d = await jget<{ hits?: Array<{ title?: string; url?: string; objectID?: string; points?: number }> }>("https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=2&query=" + encodeURIComponent(l));
  return ((d && d.hits) || []).map((h) => ({ title: cut(h.title || "", 120), snippet: "Hacker News · " + (h.points ?? 0) + " نقطة", url: h.url || "https://news.ycombinator.com/item?id=" + (h.objectID || ""), meta: "Hacker News" }));
}

/* ============================ التوجيه ============================ */

type P = { id: string; label: string; field: string; re: RegExp; run: (q: string, l: string) => Promise<Hit[]> };

const PROV: P[] = [
  { id: "meteo", label: "Open-Meteo", field: "الطقس", re: /(^|\s)(طقس|جو|الجو|الطقس|جوية|الجوية)(\s|$)|مطر|ثلج|حرارة|رطوبة|weather|forecast|temperature|humidity/i, run: (q) => meteo(q) },
  { id: "osm", label: "OpenStreetMap", field: "الأماكن", re: /(^|\s)(فين|وين)(\s|$)|كاينة|كاينه|مكان|عنوان|خريطة|موقع|(^|\s)(where|location|address|map|near)(\s|$)/i, run: (q) => osm(q) },
  { id: "pubmed", label: "PubMed", field: "الطب", re: /مرض|علاج|دواء|أعراض|اعراض|صحة|صحه|(^|\s)طب(\s|$)|سرطان|سكري|ضغط|فيتامين|health|disease|treatment|symptom|drug|medicine/i, run: (_q, l) => pubmed(l) },
  { id: "papers", label: "arXiv + Crossref", field: "أبحاث", re: /بحث علمي|ورقة|دراسة|دراسه|أبحاث|ابحاث|paper|research|arxiv|preprint|study|journal/i, run: (_q, l) => papers(l) },
  { id: "code", label: "Stack Overflow + GitHub + npm", field: "البرمجة", re: /كود|برمجة|برمجه|خطأ|خطا|دالة|مكتبة|code|error|bug|function|library|python|javascript|typescript|react|next|sql|npm|api|css|docker|git/i, run: (_q, l) => code(l) },
  { id: "crypto", label: "CoinGecko", field: "العملات الرقمية", re: /بيتكوين|بتكوين|عملة رقمية|كريبتو|bitcoin|btc|crypto|ethereum|ايثيريوم|solana|دوج/i, run: (q) => crypto(q) },
  { id: "metal", label: "gold-api", field: "الذهب والفضة", re: /ذهب|فضة|فضه|gold|silver|xau|xag/i, run: (q) => metal(q) },
  { id: "fx", label: "exchangerate-api", field: "أسعار الصرف", re: /صرف|عملة|عمله|دولار|يورو|دينار|درهم|ريال|currency|exchange|usd|eur|dzd|convert/i, run: (q) => fx(q) },
  { id: "wb", label: "World Bank", field: "إحصائيات الدول", re: /الناتج المحلي|ناتج محلي|السكان|سكان|تعداد|بطالة|تضخم|اقتصاد|gdp|population|inflation|unemployment|economy/i, run: (q, l) => worldbank(l, q) },
  { id: "books", label: "Open Library", field: "الكتب", re: /كتاب|كتب|مؤلف|رواية|روايه|book|author|novel|isbn/i, run: (q) => books(q) },
  { id: "quran", label: "alquran.cloud", field: "القرآن", re: /قرآن|قران|القرآن|القران|سورة|سوره|آية|اية|آيات|ايات|تفسير|quran|surah|verse/i, run: (q) => quran(q) },
  { id: "prayer", label: "Aladhan", field: "مواقيت الصلاة", re: /مواقيت|وقت\s*الصل|أوقات\s*الصل|صلاة\s*ال|صلاه\s*ال|أذان|اذان|الفجر|العشاء|prayer\s*time|salah|fajr/i, run: (q) => prayer(q) },
  { id: "dict", label: "dictionaryapi.dev", field: "المعاني", re: /meaning|definition|synonym|معنى|تعريف/i, run: (_q, l) => dict(l) },
  { id: "hn", label: "Hacker News", field: "أخبار التقنية", re: /تقنية|تقنيه|ذكاء اصطناعي|نموذج|نماذج|llm|(^|\s)ai(\s|$)|startup|chatgpt|openai|gemini|claude|hacker/i, run: (_q, l) => hn(l) },
];

const pick = (q: string): P[] => {
  const n = norm(q);
  return PROV.filter((p) => p.re.test(n) || p.re.test(q)).slice(0, 3);
};

/* ============================ الدمج ============================ */

const FACT = /من هو|من هي|شكون|شنو هو|وش هو|ما هو|ما هي|ماهو|وشمعنى|تعريف|who is|what is|define/i;

export type GatheredSources = { block: string; citations: Group[] };

const CHITCHAT = /^(سلام|سلام عليكم|أهلا|اهلا|مرحبا|صباح الخير|مساء الخير|كيفك|كيف حالك|شكرا|صحيت|يعطيك|hi|hello|hey|thanks|thank you|bye|ok|okay)(?=\s|$|[؟?!.,])/i;

export async function gatherSources(raw: string, opts?: { maxHits?: number; maxGroups?: number; maxChars?: number }): Promise<GatheredSources> {
  const q = (raw || "").trim();
  if (q.length < 4) return { block: "", citations: [] };
  if (q.length < 30 && CHITCHAT.test(q)) return { block: "", citations: [] };
  const l = lat(q);
  const maxHits = (opts && opts.maxHits) || 4;
  const maxGroups = (opts && opts.maxGroups) || 4;
  const maxChars = (opts && opts.maxChars) || 1100;

  const chosen = pick(q);
  const [spec, webRaw] = await Promise.all([
    Promise.all(
      chosen.map(async (p) => {
        try {
          return { label: p.label, field: p.field, items: await within<Hit[]>(p.run(q, l), 2800, []) } as Group;
        } catch {
          return null;
        }
      })
    ),
    Promise.all([
      within<Hit[]>(tavily(q), 2500, []),
      within<Hit[]>(news(q), 2200, []),
      within<Hit[]>(wiki(q), 2500, []),
      within<Hit[]>(ddg(q), 1200, []),
      /(ماتش|مباراة|نتيجة|دوري|كأس|كاس|فاز|ربح|match|score|result)/i.test(q) ? within<Hit[]>(news(q + " نتيجة"), 2200, []) : Promise.resolve([] as Hit[]),
    ]),
  ]);
  let hits = webRaw.flat().filter((h) => h.url);
  if (!hits.length && !spec.some((s) => s && s.items.length)) {
    const simple = kws(q).slice(0, 3).join(" ");
    if (simple && simple !== q) hits = (await Promise.all([within<Hit[]>(news(simple), 2200, []), within<Hit[]>(wiki(simple), 2400, []), within<Hit[]>(ddg(simple), 1200, [])])).flat().filter((h) => h.url);
  }

  const grouped = new Map<string, Group>();
  for (const h of hits) {
    const label = (h.meta || "الويب").split(" · ")[0];
    if (!grouped.has(label)) grouped.set(label, { label, field: "الويب", items: [] });
    const gg = grouped.get(label);
    if (gg && gg.items.length < 3) gg.items.push({ title: h.title, snippet: h.snippet, url: h.url, meta: (h.meta || "").split(" · ").slice(1).join(" · ") });
  }
  const webGroups = Array.from(grouped.values());
  const specOk = spec.filter((s): s is Group => !!s && s.items.length > 0);
  const newsG = webGroups.filter((x) => x.label.indexOf("أخبار") >= 0).map((x) => ({ ...x, items: x.items.slice(0, 2) }));
  const wikiG = webGroups.filter((x) => x.label.indexOf("ويكيبيديا") >= 0);
  const restG = webGroups.filter((x) => newsG.every((n) => n.label !== x.label) && !wikiG.includes(x));

  const nq = norm(q);
  const ordered: Group[] = FACT.test(nq)
    ? [...wikiG, ...specOk, ...restG, ...newsG]
    : specOk.length
      ? [...specOk, ...wikiG, ...newsG, ...restG]
      : [...newsG, ...wikiG, ...restG];

  const groups: Group[] = ordered.slice(0, maxGroups).filter((x) => x.items.length > 0);
  if (!groups.length) return { block: "", citations: [] };

  const lines: string[] = [];
  let n = 0;
  let used = 0;
  for (const gr of groups) {
    const body: string[] = [];
    for (const it of gr.items) {
      if (n >= maxHits || used >= maxChars) break;
      n += 1;
      const line = "[" + n + "] " + it.title + (it.meta ? " — " + it.meta : "") + (it.snippet ? "\n    " + cut(it.snippet, 190) : "") + (it.url ? "\n    " + it.url : "");
      used += line.length;
      body.push(line);
    }
    if (body.length) lines.push("## " + gr.label + " (" + gr.field + ")\n" + body.join("\n"));
    if (n >= maxHits || used >= maxChars) break;
  }
  if (!lines.length) return { block: "", citations: [] };

  const block =
    "\n\n=== مصادر من الإنترنت ===\n" + lines.join("\n\n") +
    "\n\nالأرقام والتواريخ والأسماء من هاد المصادر، وكل معلومة منها اكتب بعدها [رقمها]. إذا ما كفاوش قول «المصادر ما كتفصلش» وما تخترعش. بلا قائمة روابط فـ الأخير." +
    "\nماتكتبش أبداً كلمات داخلية بحال «التعليمات» أو «التوجيهات» أو «النظام» — جاوب كأنك أنت اللي حسبت وبحثت." +
    "\nإذا المصدر فيه «قبل N يوم» وكبر الرقم (أكثر من 60 يوم) والسؤال على حاجة جديدة/سعر/نتيجة/أخبار، قول بصراحة: «ما لقيتش معلومات جديدة، آخر اللي لقيت من [التاريخ]» — وماتقولش «قاعدة معرفتي توقفت» ولا تاريخ تدريب." +
    "\nإذا السؤال على «غداً» ولا «هذا الأسبوع»، استعمل الحقول المسمّاة (غداً / بعد غد / قبل N يوم) وماتخلطش بيناتهم.";
  return { block, citations: groups };
}

export const listSources = (q: string): Array<{ label: string; field: string }> => pick(q).map((p) => ({ label: p.label, field: p.field }));
