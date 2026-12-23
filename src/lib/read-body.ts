/**
 * قراءة جسم الطلب بأي شكل: JSON · form-urlencoded · multipart · query
 *
 * الجذر تاع مشكل 400 bad_request:
 * كان الـ API كيقرا غير `req.json()`، فأي عميل كيصيفط form-data ولا نص
 * عادي كان ياخد 400 بلا حتى فائدة. دك كنقبلو كلشي و كنرجّعو خريطة نصية.
 */
export type FlatBody = Record<string, string>;

export async function readBody(req: Request): Promise<FlatBody> {
  const out: FlatBody = {};

  try {
    new URL(req.url).searchParams.forEach((value, key) => {
      out[key] = value;
    });
  } catch {
    /* ignore */
  }

  const contentType = (req.headers.get("content-type") ?? "").toLowerCase();

  let raw = "";
  try {
    raw = await req.text();
  } catch {
    raw = "";
  }

  const text = raw.trim();
  if (text.length === 0) return out;

  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (value === null || value === undefined) continue;
          if (typeof value === "object") continue;
          out[key] = String(value);
        }
        return out;
      }
    } catch {
      /* كمل */
    }
  }

  if (contentType.includes("multipart/form-data")) {
    try {
      const form = await new Response(text, { headers: { "content-type": contentType } }).formData();
      form.forEach((value, key) => {
        if (typeof value === "string") out[key] = value;
      });
    } catch {
      /* ignore */
    }
    return out;
  }

  if (contentType.includes("application/x-www-form-urlencoded") || text.includes("=")) {
    try {
      new URLSearchParams(text).forEach((value, key) => {
        out[key] = value;
      });
    } catch {
      /* ignore */
    }
  }

  return out;
}
