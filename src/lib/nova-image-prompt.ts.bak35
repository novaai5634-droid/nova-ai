/**
 * nova-image-prompt.ts — بناء prompt الصورة فـ Nova AI
 *
 * وحدة واحدة، كتعالج كل الحالات، ما كترميش exception أبداً:
 *   - دارجة / عربية / فرنسية / إنجليزية / مخلوطة
 *   - كلام طلب: "اريد صورة", "نحب صورة فيها", "dessine", "draw me"
 *   - أسماء أعلام (جامع، قصر، برج، مدينة) → من ويكيداطا + ويكيبيديا + OpenStreetMap
 *   - الـ AI كيكتب اسم غالط أو كيزيد اسم ما طلبش → كيتصلّح / كيتحيّد
 *   - كلمات مكرّرة، prompt طويل، لوجو، إدخال فارغ أو رموز
 *
 * المصادر: Google (clients5/clients1/gtx) + MyMemory للترجمة
 *          Wikidata + Wikipedia + Nominatim للقواميس
 */

const TR_TIMEOUT = 6000;
const DICT_TIMEOUT = 4500;
const TOTAL_BUDGET = 9000; // سقف عام بالمللي ثانية
const MAX_WORDS = 28;
const STYLE_TAIL = "photorealistic, sharp focus, high detail";
const LOGO_TAIL = ""; // nova35: الشارة كترسمها الواجهة، بلا تكرار فـ الـ prompt

const UA = "NovaAI/1.0 (+https://nova-ai-omega-steel.vercel.app; novaai5634@gmail.com)";

const cache = new Map<string, string>();

function clean(t: any): string {
  const s = typeof t === "string" ? t : "";
  return s.replace(/\s+/g, " ").replace(/^["'«»\s]+|["'«»\s]+$/g, "").trim();
}

function norm(w: string): string {
  return String(w || "").toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, "");
}

function words(s: string): string[] {
  return String(s || "").split(/\s+/).filter(Boolean);
}

function opt(ms: number): any {
  return { headers: { "user-agent": UA, "accept-language": "en,ar;q=0.8" }, signal: AbortSignal.timeout(ms) };
}

function latin(s: string): boolean {
  return /[a-zA-Z]/.test(s) && !/[^\x00-\x7F]/.test(s);
}

function isArabic(s: string): boolean {
  return /[^\x00-\x7F]/.test(s);
}

function isFrench(s: string): boolean {
  if (/[àâçéèêëîïôûùüÿœæ]/i.test(s)) return true;
  const hits = (s.toLowerCase().match(/\b(le|la|les|des|une|un|avec|dans|sur|pour|au|du|et|de)\b/g) || []).length;
  return hits >= 2;
}

/* ───────── تنظيف كلام الطلب (عربي/دارجة/فرنسي/إنجليزي) ───────── */
function stripRequest(raw: string): string {
  let s = clean(raw);
  s = s.replace(
    /^(?:اريد|أريد|بغيت|حاب|حابة|نحب|نريد|نشتي|ارسم|ارسملي|رسم|اعطني|عطيني|دير|ديرلي|سوي|عمل|اعمل|اصنع)\s+/i,
    ""
  );
  s = s.replace(/^(?:please\s+)?(?:draw|generate|create|make|show|give)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|illustration|drawing)?\s*(?:of|for|about)?\s*/i, "");
  s = s.replace(/^(?:dessine|crée|créer|génère|fais|montre)(?:\s+moi)?\s*(?:une?\s+)?(?:image|photo|illustration|dessin)?\s*(?:de|d'|du|des)?\s*/i, "");
  s = s.replace(/(?:صورة|صوره|رسمة|رسمه|تصميم|لوحة)\s*(?:فيها|فيه|في|ل|عن|ديال|تع|باينة)?\s*/gi, "");
  s = s.replace(/\s+/g, " ").trim();
  return s.length >= 3 ? s : clean(raw);
}

/* ───────── الموضوع: كيتقصّ عند أول حرف جر / وقت ───────── */
function head(raw: string): string {
  const s = stripRequest(raw);
  const m = s.search(
    /\s(?:في|فوق|تحت|على|عند|قرب|وسط|وقت|مع|ليلا|ليلاً|نهارا|نهاراً|صباحا|صباحاً|مساء|بعد|قبل|داخل|خارج|بين|نحو|حول)\s/
  );
  const cut = m > 3 ? s.slice(0, m) : s;
  const out = clean(cut);
  return out.length >= 3 ? out : s;
}

/* ───────── الترجمة: 4 مصادر، الأسرع لي كيرد بالصحيح كيربح ───────── */
function validTr(t: any): boolean {
  const s = typeof t === "string" ? t : "";
  if (!/[a-zA-Z]/.test(s)) return false;
  if (s.replace(/[^a-zA-Z]/g, "").length < 2) return false;
  if (/<html|\/div|captcha|forbidden|quota|session is invalid|error code|status code/i.test(s)) return false;
  return true;
}

async function raceStrings(tasks: Promise<string>[]): Promise<string> {
  return new Promise((resolve) => {
    let open = tasks.length;
    let done = false;
    if (!open) return resolve("");
    for (const p of tasks) {
      p.then((v) => {
        if (!done && validTr(v)) {
          done = true;
          resolve(clean(v));
        }
      })
        .catch(() => {})
        .then(() => {
          if (--open === 0 && !done) resolve("");
        });
    }
  });
}

async function translate(text: string, src: string): Promise<string> {
  const t = clean(text);
  if (!t) return "";
  const key = "tr:" + src + ":" + t;
  const hit = cache.get(key);
  if (hit) return hit;

  const q = encodeURIComponent(t.slice(0, 800));
  const tasks: Promise<string>[] = [];

  const g = (host: string) =>
    (async () => {
      const r = await fetch("https://" + host + "/translate_a/t?client=dict-chrome-ex&sl=auto&tl=en&q=" + q, opt(TR_TIMEOUT));
      const j: any = await r.json();
      return Array.isArray(j) && Array.isArray(j[0]) ? String(j[0][0] || "") : "";
    })();

  tasks.push(g("clients5.google.com"));
  tasks.push(g("clients1.google.com"));

  tasks.push((async () => {
    const r = await fetch(
      "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=" + q,
      opt(TR_TIMEOUT)
    );
    const j: any = await r.json();
    const arr: any = j && j[0];
    return Array.isArray(arr) ? arr.map((x: any) => (Array.isArray(x) ? x[0] : "")).join(" ") : "";
  })());

  tasks.push((async () => {
    await new Promise((r) => setTimeout(r, 800));
    const r = await fetch(
      "https://api.mymemory.translated.net/get?q=" + q + "&langpair=" + (src || "ar") + "|en",
      opt(TR_TIMEOUT + 1000)
    );
    const j: any = await r.json();
    const d: any = j && j.responseData;
    return clean(d && d.translatedText);
  })());

  const out = await raceStrings(tasks);
  if (out) cache.set(key, out);
  return out;
}

/* ───────── القواميس الكبيرة ───────── */
type Named = { name: string; place: string };

async function wikidata(h: string): Promise<string> {
  try {
    const r = await fetch(
      "https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&limit=2&uselang=en&language=ar&search=" +
        encodeURIComponent(h.slice(0, 200)),
      opt(DICT_TIMEOUT)
    );
    const j: any = await r.json();
    for (const it of (j && j.search) || []) {
      const lbl = it && it.display && it.display.label && it.display.label.value;
      if (lbl && latin(lbl)) return clean(lbl);
    }
    return "";
  } catch {
    return "";
  }
}

async function wikipedia(h: string): Promise<string> {
  try {
    const s = await fetch(
      "https://ar.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=1&srsearch=" +
        encodeURIComponent(h.slice(0, 200)),
      opt(DICT_TIMEOUT)
    );
    const sj: any = await s.json();
    const title = sj && sj.query && sj.query.search && sj.query.search[0] && sj.query.search[0].title;
    if (!title) return "";
    const l = await fetch(
      "https://ar.wikipedia.org/w/api.php?action=query&format=json&prop=langlinks&lllang=en&redirects=1&titles=" +
        encodeURIComponent(title),
      opt(DICT_TIMEOUT)
    );
    const lj: any = await l.json();
    const pages: any = (lj && lj.query && lj.query.pages) || {};
    const p: any = (Object.values(pages) as any[])[0] || {};
    const ll = p && p.langlinks && p.langlinks[0];
    const name = clean(ll && (ll["*"] || ll.title || ""));
    return latin(name) ? name : "";
  } catch {
    return "";
  }
}

async function osm(h: string): Promise<Named> {
  try {
    const r = await fetch(
      "https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=en&q=" +
        encodeURIComponent(h.slice(0, 200)),
      opt(DICT_TIMEOUT)
    );
    const j: any = await r.json();
    const hit: any = Array.isArray(j) && j[0];
    if (!hit) return { name: "", place: "" };
    const name = clean(hit.name || "");
    const parts = String(hit.display_name || "")
      .split(",")
      .map((x: string) => x.trim())
      .filter((x) => latin(x));
    const place = clean(parts.slice(-2).join(", "));
    return { name: latin(name) ? name : "", place };
  } catch {
    return { name: "", place: "" };
  }
}

function contains(outer: string, inner: string): boolean {
  const o = clean(outer).toLowerCase();
  const i = clean(inner).toLowerCase();
  return !!i && !!o && o !== i && o.indexOf(i) >= 0;
}

async function dictionary(h: string): Promise<{ name: string; place: string }> {
  const key = "dict:" + h;
  const hit = cache.get(key);
  if (hit) {
    const [n, p] = hit.split("\u0001");
    return { name: n, place: p || "" };
  }
  const [a, b, c] = await Promise.all([wikidata(h), wikipedia(h), osm(h)]);
  const cands = [a, b, c.name].filter((x) => !!x);
  let best = a || cands[0] || "";
  for (const x of cands) {
    if (x === best) continue;
    if (contains(x, best) && words(x).length <= words(best).length + 2) best = x;
  }
  cache.set(key, best + "\u0001" + (c.place || ""));
  return { name: best, place: c.place || "" };
}

/* ───────── تركيب الـ prompt ───────── */
function subjectFrom(tr: string): string {
  const stop = /^(in|at|on|near|of|with|by|during|under|over|above|from|to|and|the)$/i;
  const out: string[] = [];
  for (const w of words(tr)) {
    if (stop.test(w.replace(/[.,;:]+$/, ""))) break;
    out.push(w.replace(/[.,;:]+$/, ""));
    if (out.length >= 5) break;
  }
  const phrase = clean(out.join(" "));
  return phrase && words(phrase).length >= 2 ? phrase : "";
}

function corroborated(name: string, tr: string): boolean {
  const n = words(name).map(norm).filter(Boolean);
  if (!n.length) return false;
  const t = words(tr).map(norm).filter(Boolean);
  if (!t.length) return true;
  let hit = 0;
  for (const w of n) if (t.indexOf(w) >= 0) hit++;
  return hit >= Math.max(1, Math.ceil(n.length * 0.5));
}

function fixSubject(prompt: string, subject: string): string {
  const s = clean(subject);
  if (!s) return prompt;
  const seg0 = prompt.split(",")[0] || "";
  const w = words(seg0);
  if (w.length < 3) return prompt;
  const limit = Math.min(w.length, 9);
  let start = -1;
  let end = -1;
  for (let i = 1; i < limit; i++) {
    if (!/^[A-Z]/.test(w[i] || "")) continue;
    let j = i;
    while (j < w.length && /^[A-Z]/.test(w[j] || "")) j++;
    if (j - i >= 2) {
      start = i;
      end = j;
      break;
    }
  }
  if (start < 0) return prompt;
  const runN = w.slice(start, end).map(norm).filter(Boolean).join(" ");
  const subN = words(s).map(norm).filter(Boolean).join(" ");
  if (runN === subN) return prompt;
  const headPart = w.slice(0, start).join(" ");
  const tailPart = w.slice(end).join(" ");
  return (headPart ? headPart + " " : "") + s + (tailPart ? " " + tailPart : "") + prompt.slice(seg0.length);
}

function dedupe(prompt: string): string {
  const out: string[] = [];
  for (const w of words(prompt)) {
    const prev = out.length ? out[out.length - 1] : "";
    const a = norm(w);
    const b = norm(prev);
    if (a && b && a === b) continue;
    out.push(w);
  }
  return clean(out.join(" ").replace(/\s+,/g, ",").replace(/,\s*,/g, ",")).replace(/[,;]\s*$/, "");
}

function dropStray(prompt: string, known: string): string {
  const segs = prompt.split(",").map((x) => x.trim()).filter(Boolean);
  if (segs.length < 2) return prompt;
  const kw = words(known).map(norm).filter((x) => x.length > 3);
  const kept = segs.filter((seg, i) => {
    if (i === 0) return true;
    const low = seg.toLowerCase();
    if (kw.some((k) => low.includes(k))) return true;
    if (/^(logo|image|photo|vector|illustration)/i.test(seg)) return true;
    const sw = words(seg);
    const properOnly = sw.length >= 2 && sw.every((x) => /^[A-Z][A-Za-z'’.-]*$/.test(x));
    return !properOnly;
  });
  const out = kept.join(", ");
  return out.length >= 3 ? out : prompt;
}

function trimWords(prompt: string, max: number): string {
  if (words(prompt).length <= max) return prompt;
  const segs = prompt.split(",");
  let out = "";
  for (const s of segs) {
    const cand = out ? out + "," + s : s;
    if (words(cand).length > max && out) break;
    out = cand;
  }
  out = clean(out);
  if (words(out).length > max) out = words(out).slice(0, max).join(" ");
  return out.replace(/[,،]\s*$/, "");
}

function hasCity(tr: string): boolean {
  return /\b(?:in|at|near|on)\s+[A-Z][A-Za-z'’-]+/.test(String(tr || ""));
}

function ensurePlace(prompt: string, place: string, osmName: string, tr: string): string {
  const p = clean(place);
  if (!p) return prompt;
  if (hasCity(tr)) return prompt;              // الترجمة راهي فيها المدينة → ما نزيدوش
  if (!osmName || !corroborated(osmName, tr)) return prompt; // الاسم ما مؤكَّدش → ما نخمّنوش
  const p0 = clean(p.split(",")[0] || "");
  if (!p0 || !latin(p0)) return prompt;
  if (prompt.toLowerCase().includes(p0.toLowerCase())) return prompt;
  if (words(prompt).length > 30) return prompt;
  return prompt + ", " + p;
}

/* ───────── الدالة العمومية ───────── */
async function buildUnbounded(text: string): Promise<string> {
  const raw = clean(text);
  if (!raw) return "";

  const core = stripRequest(raw);
  const wantLogo = /(شعار|لوجو|logo|icon|embleme|emblem|brandmark)/i.test(raw);

  // إدخال غير نصي / رموز برك
  if (!/[a-zA-Z\u0600-\u06FF]/.test(core)) return raw.slice(0, 120);

  const ltr = latin(core);
  const src = isArabic(core) ? "ar" : isFrench(core) ? "fr" : "";

  const needTr = src !== "";
  const tr = needTr ? await translate(core, src) : core;

  const h = head(raw);
  const full = stripRequest(raw);
  const [dict, fullOsm] = await Promise.all([
    dictionary(h).catch(() => ({ name: "", place: "" })),
    (full && full !== h ? osm(full) : Promise.resolve({ name: "", place: "" })).catch(() => ({ name: "", place: "" })),
  ]);

  let out = clean(tr || dict.name || core);

  // اسم الموضوع: الأصح بين الترجمة و القواميس
  let subject = subjectFrom(tr);
  if (!subject || words(subject).length < 2) subject = dict.name;
  if (subject && corroborated(subject, tr)) out = fixSubject(out, subject);
  else if (dict.name && corroborated(dict.name, tr)) out = fixSubject(out, dict.name);

  out = ensurePlace(out, fullOsm.place || dict.place, fullOsm.name, tr);
  out = dropStray(out, dict.name || subject);
  out = dedupe(out);

  if (wantLogo) {
    out = LOGO_TAIL ? dedupe(out + ", " + LOGO_TAIL) : out; // nova35
  } else {
    out = trimWords(out, MAX_WORDS);
    if (!/photorealistic|sharp focus|high detail|hyperreal|8k/i.test(out)) out = out + ", " + STYLE_TAIL;
    out = dedupe(out);
  }

  if (!latin(out)) return ""; // ما بقاش لاتيني → نخليو المسار القديم
  return out.slice(0, 480);
}

export async function buildImagePrompt(text: string): Promise<string> {
  try {
    const bounded = await Promise.race([
      buildUnbounded(text),
      new Promise<string>((r) => setTimeout(() => r(""), TOTAL_BUDGET)),
    ]);
    return clean(bounded);
  } catch {
    return "";
  }
}

export default buildImagePrompt;

