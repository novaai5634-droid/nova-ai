export type SearchResult = { title: string; url: string; snippet: string };

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

function decodeEntities(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, " ");
}

function stripTags(s: string) {
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function resolveBingUrl(href: string): string {
  const url = decodeEntities(href);
  if (url.includes("bing.com/ck/a")) {
    try {
      const u = new URL(url).searchParams.get("u");
      if (u && u.startsWith("a1")) {
        return Buffer.from(u.slice(2).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      }
    } catch {
      /* ignore */
    }
  }
  return url;
}

async function bingSearch(query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=ar`, {
    headers: { "User-Agent": UA, "Accept-Language": "ar,en;q=0.8" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return [];
  const html = await res.text();
  const out: SearchResult[] = [];
  for (const block of html.split('<li class="b_algo"').slice(1)) {
    const a = /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    if (!a) continue;
    const url = resolveBingUrl(a[1]);
    if (!/^https?:\/\//.test(url) || /(^|\.)bing\.com\//.test(url.replace(/^https?:\/\//, ""))) continue;
    const p =
      /<p[^>]*>([\s\S]*?)<\/p>/.exec(block) ??
      /class="b_lineclamp\d*[^"]*"[^>]*>([\s\S]*?)<\/(?:div|p)>/.exec(block);
    out.push({ title: stripTags(a[2]), url, snippet: p ? stripTags(p[1]) : "" });
    if (out.length >= limit) break;
  }
  return out;
}

async function wikiSearch(query: string, limit: number): Promise<SearchResult[]> {
  const out: SearchResult[] = [];
  for (const lang of ["ar", "en"]) {
    try {
      const res = await fetch(
        `https://${lang}.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(query)}&limit=${limit}`,
        { headers: { "User-Agent": "NovaAI/1.0" }, signal: AbortSignal.timeout(8_000) },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        pages?: { title: string; key: string; description?: string; excerpt?: string }[];
      };
      for (const p of data.pages ?? []) {
        out.push({
          title: p.title,
          url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.key)}`,
          snippet: stripTags(p.excerpt ?? p.description ?? ""),
        });
      }
      if (out.length) break;
    } catch {
      /* ignore */
    }
  }
  return out.slice(0, limit);
}

export async function webSearch(query: string, limit = 6): Promise<SearchResult[]> {
  try {
    const r = await bingSearch(query, limit);
    if (r.length) return r;
  } catch {
    /* fall through */
  }
  return wikiSearch(query, limit);
}
