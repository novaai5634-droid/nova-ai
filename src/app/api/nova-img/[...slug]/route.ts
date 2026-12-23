import { createElement as h } from "react";
import { ImageResponse } from "next/og";

/**
 * /api/nova-img/prompt/<prompt>?width=1024&height=1024&seed=...
 *
 * nova36 (فوق nova35):
 *  0) تنقية prompt اللوجو: كيتحيّد الستايل الطويل و كيخلّي ستايل قصير واحد (logo mark…).
 *  1) gen.pollinations.ai بالمفتاح (Authorization: Bearer sk_...) — بلا حد 45 ثانية و بلا watermark.
 *  2) إذا طاح المفتاح → image.pollinations.ai مع Retry-After (حتى 3 محاولات، سقف ~95 ثانية).
 *  3) الوزن: صورة gen كتخرج كيفما جات (JPEG/WebP) بلا إعادة رسم PNG
 *     → 1.4MB PNG ولّات ~150-250KB JPEG. السرعة تاني نقصت (بلا satori).
 *  4) الشارة "Nova AI" ما بقاتش محروقة فـ الصورة: الواجهة كترسمها فوق الصورة
 *     و كترسمها فـ التحميل (canvas) → بلا تكرار.
 *  5) صورة المجاني (classic) فيها لوجو الطرف الثالث → كنقصّو 8% من الأسفل بـ satori.
 *  6) PNG ثقيل (>480KB) → كنصغّرو بـ satori (احتياط برك).
 *  7) كارت احتياط نصّو لاتيني برك (satori ما عندوش خط عربي → كان كيسبب 500).
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

const GEN = "https://gen.pollinations.ai";
const CLASSIC = "https://image.pollinations.ai";
const BRAND = "Nova AI";
const CROP = 0.08;
const MAX_WAIT_MS = 95000;
const MAX_TRIES = 3;
const DEFAULT_MODEL = "black-forest-labs/flux.1-schnell";
const HEAVY_PNG = 480 * 1024;
const SHRINK = 0.72;
const UA = "NovaAI/1.0 (+https://nova-ai-omega-steel.vercel.app)";

const SHORT_LOGO = "logo mark, minimal flat emblem, centered, vector style, high contrast";
const LOGO_STYLE = ["logo mark", "minimal flat emblem", "centered", "vector style", "high contrast"];
const LONG_LOGO = [
  "clean minimalist vector logo design",
  "flat 2d graphic emblem",
  "modern corporate branding",
  "plain solid white background",
  "vector art",
  "8k",
  "centered composition",
  "no realistic photos",
  "no people",
  "no portraits",
  "no human faces",
];

// nova36: اللوجو كيبقى بستايل قصير واحد (بلا الستايل الطويل المكرّر)
function sanitizeLogoPrompt(prompt: string): string {
  if (!/logo|emblem|brandmark|شعار|لوجو/i.test(prompt)) return prompt;
  const low = (x: string) => x.trim().toLowerCase();
  const keep: string[] = [];
  for (const seg of prompt.split(",")) {
    const v = low(seg);
    if (!v) continue;
    if (LONG_LOGO.indexOf(v) >= 0) continue;
    if (LOGO_STYLE.indexOf(v) >= 0) continue;
    keep.push(seg.trim());
  }
  const out = keep.join(", ").trim();
  if (!out) return prompt;
  return (out + ", " + SHORT_LOGO).slice(0, 480);
}

function num(v: string | null, fallback: number): number {
  const n = parseInt(v || "", 10);
  if (!n || n < 128 || n > 2048) return fallback;
  return n;
}

function token(): string {
  return String(process.env.POLLINATIONS_TOKEN || process.env.POLLINATIONS_API_KEY || "").trim();
}

function mapModel(m: string | null): string {
  const v = (m || "").trim().toLowerCase();
  if (!v || v === "flux" || v === "turbo" || v === "sana" || v === "kontext") return DEFAULT_MODEL;
  if (v.includes("/")) return v;
  return DEFAULT_MODEL;
}

// كشف النوع من البايتات (gen كيرجع JPEG عادة)
function sniff(buf: ArrayBuffer, fallback: string): string {
  const b = new Uint8Array(buf.slice(0, 16));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return "image/webp";
  }
  if (b.length >= 3 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  return fallback;
}

function ext(type: string): string {
  if (type === "image/jpeg") return "jpg";
  if (type === "image/webp") return "webp";
  if (type === "image/gif") return "gif";
  return "png";
}

type Upstream = { ok: boolean; raw?: ArrayBuffer; ct?: string; status: number; wait: number };

async function fetchOnce(url: string, headers: Record<string, string>): Promise<Upstream> {
  const r = await fetch(url, { cache: "no-store", headers });
  if (r.ok) {
    const ct = r.headers.get("content-type") || "image/png";
    if (ct.startsWith("image/")) {
      return { ok: true, raw: await r.arrayBuffer(), ct, status: 200, wait: 0 };
    }
  }
  let wait = parseInt(r.headers.get("retry-after") || "0", 10);
  if (!wait || isNaN(wait)) {
    try {
      const j: any = await r.clone().json();
      const ra = j && j.error && (j.error.retryAfter || j.error.retry_after);
      const sec = typeof ra === "number" ? ra : parseInt(String(ra || ""), 10);
      if (sec && !isNaN(sec)) wait = sec;
    } catch {}
  }
  if (!wait || isNaN(wait)) wait = 20;
  return { ok: false, status: r.status, wait: Math.min(Math.max(wait, 3), 60) };
}

function span(w: number, hh: number, src: string, objectFit: string) {
  return h("img", {
    src,
    width: w,
    height: hh,
    style: { objectFit, objectPosition: "top", width: w + "px", height: hh + "px" },
  });
}

export async function GET(req: Request, ctx: any) {
  const params = ctx && ctx.params ? await ctx.params : { slug: [] };
  const slug = (params && params.slug) || [];
  const rest = slug.join("/");
  const url = new URL(req.url);
  const q = url.searchParams;

  const width = num(q.get("width"), 1024);
  const height = num(q.get("height"), 1024);
  const seed = q.get("seed") || String(Math.floor(Math.random() * 1e6));

  const isPrompt = slug[0] === "prompt";
  const rawPrompt = isPrompt ? slug.slice(1).join("/") : rest;
  const promptText = sanitizeLogoPrompt(rawPrompt);
  const promptClean = promptText !== rawPrompt ? "1" : "0";

  const tk = token();
  let raw: ArrayBuffer | null = null;
  let ct = "image/jpeg";
  let src = "";
  let keyErr = "";

  // ── 1) بالمفتاح: gen.pollinations.ai ──
  if (tk) {
    const gq = new URLSearchParams();
    gq.set("width", String(width));
    gq.set("height", String(height));
    gq.set("seed", seed);
    gq.set("model", mapModel(q.get("model")));
    gq.set("nologo", "true");
    const genUrl = GEN + "/image/" + encodeURIComponent(promptText) + "?" + gq.toString();
    try {
      const out = await fetchOnce(genUrl, {
        accept: "image/jpeg,image/webp,image/png,image/*",
        "user-agent": UA,
        authorization: "Bearer " + tk,
      });
      if (out.ok && out.raw) {
        raw = out.raw;
        ct = out.ct || "image/jpeg";
        src = "gen";
      } else {
        keyErr = String(out.status);
      }
    } catch {
      keyErr = "net";
    }
  }

  // ── 2) بلا مفتاح (ولا المفتاح طاح): المجاني + Retry-After ──
  if (!raw) {
    const cq = new URLSearchParams();
    cq.set("width", String(width));
    cq.set("height", String(height));
    cq.set("seed", seed);
    cq.set("nologo", "true");
    cq.set("logo", "false");
    cq.set("nofeed", "true");
    const classicUrl = CLASSIC + "/prompt/" + encodeURIComponent(promptText) + "?" + cq.toString();
    const started = Date.now();
    for (let i = 0; i < MAX_TRIES; i++) {
      const left = MAX_WAIT_MS - (Date.now() - started);
      if (left <= 2000) break;
      try {
        const out = await fetchOnce(classicUrl, { accept: "image/*", "user-agent": UA });
        if (out.ok && out.raw) {
          raw = out.raw;
          ct = out.ct || "image/jpeg";
          src = "classic";
          break;
        }
        const waitMs = Math.min(out.wait * 1000, MAX_WAIT_MS - (Date.now() - started) - 1000);
        if (waitMs <= 0) break;
        await new Promise((r2) => setTimeout(r2, waitMs));
      } catch {
        break;
      }
    }
  }

  const baseHeaders: Record<string, string> = {
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Nova-Brand": BRAND,
    "X-Nova-Key": tk ? "on" : "off",
    "X-Nova-Img-Src": src || "none",
  };
  baseHeaders["X-Nova-Prompt-Clean"] = promptClean;
  if (keyErr) baseHeaders["X-Nova-Key-Error"] = keyErr;

  // ── الصورة جات ──
  if (raw) {
    const bytes = raw.byteLength;
    let type = sniff(raw, ct);

    // (أ) gen: كنرجّعو البايتات كيفما جات = وزن أخف بزاف
    if (src === "gen" && !(type === "image/png" && bytes > HEAVY_PNG)) {
      return new Response(raw, {
        headers: {
          ...baseHeaders,
          "Content-Type": type,
          "Content-Disposition": 'inline; filename="nova-ai.' + ext(type) + '"',
          "X-Nova-Bytes": String(bytes),
        },
      });
    }

    const dataUrl = "data:" + (type || "image/png") + ";base64," + Buffer.from(raw).toString("base64");

    // (ب) PNG ثقيل من gen → كنصغّرو (احتياط)
    if (src === "gen") {
      const w2 = Math.round(width * SHRINK);
      const h2 = Math.round(height * SHRINK);
      try {
        const card = h(
          "div",
          {
            style: {
              width: w2 + "px",
              height: h2 + "px",
              display: "flex",
              position: "relative",
              overflow: "hidden",
              background: "#0b0f19",
            },
          },
          span(w2, h2, dataUrl, "cover")
        );
        const res = new ImageResponse(card, { width: w2, height: h2 });
        Object.entries(baseHeaders).forEach(([k, v]) => res.headers.set(k, v));
        res.headers.set("Content-Disposition", 'inline; filename="nova-ai.jpg"');
        res.headers.set("X-Nova-Shrunk", String(SHRINK));
        return res;
      } catch {
        return new Response(raw, {
          headers: { ...baseHeaders, "Content-Type": type || "image/png"},
        });
      }
    }

    // (ج) classic: كنقصّو 8% من الأسفل باش يتحيّد لوجو الطرف الثالث (بلا شارة → بلا تكرار)
    const innerHeight = Math.round(height * (1 + CROP));
    try {
      const card = h(
        "div",
        {
          style: {
            width: width + "px",
            height: height + "px",
            display: "flex",
            position: "relative",
            overflow: "hidden",
            background: "#0b0f19",
          },
        },
        span(width, innerHeight, dataUrl, "cover")
      );
      const res = new ImageResponse(card, { width, height });
      Object.entries(baseHeaders).forEach(([k, v]) => res.headers.set(k, v));
      res.headers.set("Content-Disposition", 'inline; filename="nova-ai.jpg"');
      return res;
    } catch {
      return new Response(raw, {
        headers: { ...baseHeaders, "Content-Type": type || "image/png"},
      });
    }
  }

  // ── ما جاتش: كارت Nova (نص لاتيني برك) ──
  const busyHeaders: Record<string, string> = {
    "Cache-Control": "no-store, max-age=0",
    "Content-Disposition": 'inline; filename="nova-ai.png"',
    "X-Nova-Brand": BRAND,
    "X-Nova-Key": tk ? "on" : "off",
    "X-Nova-Img-Src": "busy",
    "X-Nova-Image-Status": "busy",
    "Retry-After": "30",
  };
  if (keyErr) busyHeaders["X-Nova-Key-Error"] = keyErr;

  try {
    const card = h(
      "div",
      {
        style: {
          width: width + "px",
          height: height + "px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: Math.round(width * 0.02),
          background: "radial-gradient(circle at 50% 30%, #1b1035 0%, #0b0f19 65%)",
        },
      },
      h("div", {
        style: {
          width: Math.round(width * 0.07) + "px",
          height: Math.round(width * 0.07) + "px",
          background: "linear-gradient(135deg,#a78bfa,#22d3ee)",
          transform: "rotate(45deg)",
          borderRadius: 10,
        },
      }),
      h("span", { style: { color: "#ffffff", fontSize: Math.round(width * 0.07), fontWeight: 800 } }, BRAND),
      h(
        "span",
        { style: { color: "rgba(226,232,240,0.85)", fontSize: Math.round(width * 0.032) } },
        "Image service is busy"
      ),
      h(
        "span",
        { style: { color: "rgba(148,163,184,0.8)", fontSize: Math.round(width * 0.024) } },
        "Please try again in a moment"
      )
    );
    const res = new ImageResponse(card, { width, height });
    Object.entries(busyHeaders).forEach(([k, v]) => res.headers.set(k, v));
    return res;
  } catch {
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    return new Response(Buffer.from(png, "base64"), {
      headers: { ...busyHeaders, "Content-Type": "image/png" },
    });
  }
}

