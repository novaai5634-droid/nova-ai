/**
 * file-text.ts — استخراج النص من **أي** صيغة ملف (سيرفر، بلا مفاتيح).
 * PDF · DOCX · DOC(جزئي) · PPTX · XLSX · ODS · CSV · TXT · MD · JSON · HTML · RTF ·
 * EPUB · SRT/VTT · الكود (js/ts/py/sql…) · و حتى الأرشيف ZIP (كيتفكّك و كيتقرا).
 */
import zlib from "node:zlib";
import { join as pathJoin } from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";
import { normalizePdfText, textQuality } from "./pdf-text";
import { nativePdfText, pdfHasTextLayer } from "./pdf-native";

export type ExtractResult = {
  text: string;
  kind: string; // pdf | docx | pptx | xlsx | text | html | epub | zip | binary …
  pages?: number;
  chars: number;
  quality: number;
  note?: string;
};

const TEXT_EXT = new Set([
  "txt", "md", "markdown", "json", "jsonl", "ndjson", "json5", "csv", "tsv", "log", "xml", "yaml", "yml", "ini", "conf", "env",
  "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "java", "c", "cpp", "cs", "go", "rs", "rb", "php", "swift", "kt",
  "sql", "sh", "bash", "ps1", "html", "htm", "css", "scss", "srt", "vtt", "tex", "r", "m", "ipynb",
]);

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

const ext = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

/** تنظيف عام: HTML entities، وسوم، مسافات زايدة */
export function cleanPlainText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<\?xml[\s\S]*?\?>/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCharCode(Number(d)))
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** نصوص من XML (Word/PowerPoint) مع احترام الفواصل بين الفقرات */
function xmlToText(xml: string): string {
  return cleanPlainText(
    xml
      .replace(/<w:p(?=[ >])/g, "\n<w:p")
      .replace(/<a:p(?=[ >])/g, "\n<a:p")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br\/>/g, "\n"),
  );
}

/** استخراج نص من OLE قديم (DOC/XLS) — جزئي لكن كينقذ الموقف */
function oleStrings(buf: Buffer): string {
  const out: string[] = [];
  // ASCII/UTF-8 strings
  const ascii = buf.toString("latin1").match(/[\x20-\x7E\u00A0-\u00FF]{8,}/g) ?? [];
  out.push(...ascii.filter((s) => /[A-Za-z\u0600-\u06FF]/.test(s)));
  // UTF-16LE (نص عربي/إنجليزي فـ DOC)
  const utf16 = buf.toString("utf16le").match(/[\u0600-\u06FFA-Za-z0-9 \u060C.,:؛!?()\-]{8,}/g) ?? [];
  out.push(...utf16);
  const joined = out.join("\n");
  return cleanPlainText(joined).slice(0, 300_000);
}

/** تدفّقات نصية فقط: اللي كيتفكّ ضغطهم و فيهم عمليات نص (BT/Tj/TJ) */
function pdfTextStreams(buf: Buffer): string[] {
  const out: string[] = [];
  const latin = buf.toString("latin1");
  const re = /stream\r?\n?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(latin))) {
    const start = m.index + m[0].length;
    const end = latin.indexOf("endstream", start);
    if (end < 0) continue;
    const chunk = buf.subarray(start, end);
    let content = "";
    try {
      content = zlib.inflateSync(chunk).toString("latin1");
    } catch {
      const raw = chunk.toString("latin1");
      // غير إلا كان نص واضح (بلا ضغط) و فيه عمليات نص
      content = /\bT[Jj]\b/.test(raw) ? raw : "";
    }
    if (content && /\bBT\b/.test(content)) out.push(content);
    re.lastIndex = end;
  }
  return out;
}

function decodePdfString(raw: string): string {
  return raw.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_m, g: string) => {
    if (/^[0-7]+$/.test(g)) return String.fromCharCode(parseInt(g, 8));
    const map: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
    return map[g] ?? g;
  });
}

const JUNK = /[\u0000-\u0008\u000b\u000e-\u001f\ufffd]/g;

/** بايتات latin1 العالية (0x80–0xFF) = دليل على ضجيج ثنائي ماشي نص */
function looksLikeGarbage(text: string): boolean {
  if (text.length < 40) return false;
  let junk = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if ((c >= 0x80 && c <= 0xff) || c === 0xfffd) junk++;
  }
  return junk / text.length > 0.12;
}

/** محرك احتياطي بلا أي مكتبة: Flate + عمليات Tj/TJ (كنستعملوه غير إلا فشل الأساسي) */
export function builtinPdfText(buf: Buffer): { text: string; pages: number } {
  const out: string[] = [];
  for (const stream of pdfTextStreams(buf)) {
    const token = /\((?:\\.|[^\\()])*\)|\bT[dD*]\b|\bET\b/g;
    let m: RegExpExecArray | null;
    while ((m = token.exec(stream))) {
      const t = m[0];
      if (t.startsWith("(")) {
        const piece = decodePdfString(t.slice(1, -1));
        const junk = (piece.match(JUNK) ?? []).length;
        if (piece.trim() && junk / Math.max(piece.length, 1) < 0.25) out.push(piece);
      } else {
        out.push("\n");
      }
    }
    out.push("\n");
  }
  const pages = (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  return { text: cleanPlainText(out.join("")), pages };
}

/** محرك PDF #1: pdfjs-dist مباشرة (بلا canvas) — أحسن جودة و كيفهم العربي */
async function pdfjsExtract(buf: Buffer): Promise<{ text: string; pages: number; note: string }> {
  const base =
    process.env.NOVA_PDFJS_ASSETS || pathJoin(process.cwd(), "node_modules", "pdfjs-dist");
  // تحميل بمسار مطلق (الحزمة external) — باش ما يتكسّرش التجميع
  const entry = pathJoin(base, "legacy", "build", "pdf.mjs");
  let m: any;
  try {
    m = await import(pathToFileURL(entry).href);
  } catch {
    m = await import("pdfjs-dist/legacy/build/pdf.mjs");
  }
  const pdfjs = m?.getDocument ? m : (m?.default ?? m);
  if (typeof pdfjs?.getDocument !== "function") throw new Error("pdfjs غير متاح");
  try {
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
      pathJoin(base, "legacy", "build", "pdf.worker.mjs"),
    ).href;
  } catch {
    /* كيخدم fake worker */
  }
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buf),
    cMapUrl: `${pathJoin(base, "cmaps")}/`,
    cMapPacked: true,
    standardFontDataUrl: `${pathJoin(base, "standard_fonts")}/`,
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  const pages = doc.numPages ?? 0;
  const parts: string[] = [];
  for (let i = 1; i <= pages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let line = "";
    for (const it of tc.items as Array<{ str?: string; hasEOL?: boolean }>) {
      line += it.str ?? "";
      if (it.hasEOL) {
        parts.push(line);
        line = "";
      }
    }
    if (line) parts.push(line);
    parts.push("");
    page.cleanup?.();
  }
  await doc.destroy?.();
  return { text: parts.join("\n"), pages, note: "engine=pdfjs" };
}

/** محرك PDF #2: pdf-parse (كيتحمّل ديناميكياً) */
async function pdfParseExtract(buf: Buffer): Promise<{ text: string; pages: number; note: string }> {
  const mod: any = await import("pdf-parse");
  const Ctor = mod?.PDFParse ?? mod?.default?.PDFParse ?? mod?.default;
  if (typeof Ctor !== "function") throw new Error("pdf-parse غير متاح");
  const parser = new Ctor({ data: new Uint8Array(buf) });
  const res = await parser.getText();
  await parser.destroy?.();
  return { text: res?.text ?? "", pages: res?.total ?? 0, note: "engine=pdf-parse" };
}

/**
 * PDF: 3 محرّكات بالترتيب (pdfjs ← pdf-parse ← محرك داخلي بلا مكتبات).
 * عمرها ما كترمي exception، و كترجّع سبب فشل كل محرك باش نعرفو نصلحو.
 */
async function pdfExtract(buf: Buffer): Promise<ExtractResult> {
  const diag: string[] = [];
  // صورة ممسوحة بلا طبقة نص ⇒ نقولوها بصراحة بدل ما نخترعو نص
  if (!pdfHasTextLayer(buf)) {
    return {
      text: "",
      kind: "pdf",
      pages: 0,
      chars: 0,
      quality: 0,
      note: "PDF بلا طبقة نص (ممسوح/تصاور) — محتاج OCR، ما نخترعش المحتوى.",
    };
  }
  const nativeEngine = async (b: Buffer) => {
    const r = nativePdfText(b);
    return { text: r.text, pages: r.pages, note: "engine=native" };
  };
  for (const [name, fn] of [
    ["pdfjs", pdfjsExtract],
    ["pdf-parse", pdfParseExtract],
    ["native", nativeEngine],
  ] as const) {
    try {
      const r = await fn(buf);
      const t = normalizePdfText(r.text);
      if (t.length >= 60) {
        return { text: t, kind: "pdf", pages: r.pages, chars: t.length, quality: textQuality(t), note: r.note };
      }
      diag.push(`${name}: نص قليل (${t.length})`);
    } catch (err) {
      diag.push(`${name}: ${String((err as Error)?.message ?? err).slice(0, 90)}`);
    }
  }
  const fb = builtinPdfText(buf);
  let t = normalizePdfText(fb.text);
  // بلا طبقة نص (ممسوح): ضجيج بايتات ماشي كلمات
  const wordish = (t.match(/[A-Za-z\u0600-\u06FF]{2,}/g) ?? []).length;
  if (t.length && wordish < 5) t = "";
  if (t.length < 200 || looksLikeGarbage(t)) {
    const ole = normalizePdfText(oleStrings(buf));
    if (ole.length > t.length && !looksLikeGarbage(ole)) t = ole;
    else if (looksLikeGarbage(t)) t = "";
  }
  return {
    text: t,
    kind: "pdf",
    pages: fb.pages,
    chars: t.length,
    quality: textQuality(t),
    note: t ? `engine=builtin · ${diag.join(" | ")}` : `PDF بلا طبقة نص · ${diag.join(" | ")}`,
  };
}

/** كل الصيغ اللي مبنية على ZIP (docx/pptx/xlsx/ods/epub/zip) */
async function zipExtract(buf: Buffer, name: string): Promise<ExtractResult> {
  const zip = await JSZip.loadAsync(buf);
  const files = Object.keys(zip.files);
  const kindOf = (() => {
    if (files.some((f) => f === "word/document.xml")) return "docx";
    if (files.some((f) => f.startsWith("ppt/slides/slide"))) return "pptx";
    if (files.some((f) => f === "xl/workbook.xml")) return "xlsx";
    if (files.some((f) => f === "content.xml")) {
      // نعرفو النوع من mimetype (odt/ods/odp)
      return "odf";
    }
    if (files.some((f) => f === "mimetype" || f.includes(".xhtml") || f.includes(".opf"))) return "epub";
    return "zip";
  })();

  if (kindOf === "docx") {
    const doc = await zip.file("word/document.xml")!.async("string");
    const text = xmlToText(doc);
    return { text, kind: "docx", chars: text.length, quality: textQuality(text) };
  }

  if (kindOf === "pptx") {
    const slides = files.filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => {
      const n = (s: string) => Number(s.match(/slide(\d+)/)?.[1] ?? 0);
      return n(a) - n(b);
    });
    const parts: string[] = [];
    for (const f of slides) {
      const xml = await zip.file(f)!.async("string");
      parts.push(`\n— شريحة ${parts.length + 1} —\n` + xmlToText(xml));
    }
    const text = cleanPlainText(parts.join("\n"));
    return { text, kind: "pptx", pages: slides.length, chars: text.length, quality: textQuality(text) };
  }

  if (kindOf === "xlsx") {
    const shared = zip.file("xl/sharedStrings.xml");
    const sharedXml = shared ? await shared.async("string") : "";
    const sharedStrings = [...sharedXml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => cleanPlainText(m[1]!));
    const sheets = files.filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort();
    const out: string[] = [];
    for (const s of sheets) {
      const xml = await zip.file(s)!.async("string");
      out.push(`\n— ورقة ${out.length + 1} —`);
      for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells: string[] = [];
        for (const c of row[1]!.matchAll(/<c[^>]*?(t="(\w+)")?[^>]*>([\s\S]*?)<\/c>/g)) {
          const type = c[2];
          const inner = c[3] ?? "";
          const v = inner.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1];
          const isInline = inner.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/)?.[1];
          if (isInline) cells.push(cleanPlainText(isInline));
          else if (v === undefined) cells.push("");
          else if (type === "s") cells.push(sharedStrings[Number(v)] ?? "");
          else cells.push(v);
        }
        if (cells.some((x) => x.trim())) out.push(cells.join(" | "));
      }
    }
    const text = cleanPlainText(out.join("\n"));
    return { text, kind: "xlsx", pages: sheets.length, chars: text.length, quality: textQuality(text) };
  }

  if (kindOf === "odf") {
    const mtEntry = zip.file("mimetype");
    const mt = mtEntry ? await mtEntry.async("string") : "";
    const kind = mt.includes("spreadsheet")
      ? "ods"
      : mt.includes("presentation")
        ? "odp"
        : name.toLowerCase().endsWith(".ods")
          ? "ods"
          : name.toLowerCase().endsWith(".odp")
            ? "odp"
            : "odt";
    const xml = await zip.file("content.xml")!.async("string");
    const step = xml
      .replace(/<text:[ph](?=[ >\/])/g, "\n<text:p")
      .replace(/<table:table-cell(?=[ >\/])/g, " | <table:table-cell")
      .replace(/<table:table-row(?=[ >\/])/g, "\n<table:table-row")
      .replace(/<draw:page(?=[ >\/])/g, "\n§صفحة§<draw:page");
    const text = cleanPlainText(step);
    const pages = kind === "odp" ? (xml.match(/<draw:page(?=[ >\/])/g) ?? []).length : 0;
    return { text, kind, pages, chars: text.length, quality: textQuality(text) };
  }

  if (kindOf === "epub") {
    const docs = files.filter((f) => /\.(x?html|htm)$/i.test(f)).sort();
    const parts: string[] = [];
    for (const f of docs.slice(0, 80)) parts.push(await zip.file(f)!.async("string"));
    const text = cleanPlainText(parts.join("\n"));
    return { text, kind: "epub", pages: docs.length, chars: text.length, quality: textQuality(text) };
  }

  // ZIP عادي: نقراو الملفات النصية اللي فيه
  const entries = files.filter((f) => !zip.files[f]!.dir).slice(0, 40);
  const parts: string[] = [];
  for (const f of entries) {
    if (TEXT_EXT.has(ext(f)) || /\.(txt|md|csv|json|xml|html)$/i.test(f)) {
      parts.push(`\n— ${f} —\n` + (await zip.file(f)!.async("string")));
    }
    if (parts.join("").length > 250_000) break;
  }
  const text = cleanPlainText(parts.join("\n"));
  return {
    text,
    kind: "zip",
    chars: text.length,
    quality: textQuality(text),
    note: text ? undefined : "الأرشيف ما فيهش ملفات نصية.",
  };
}

/** الدالة الرئيسية */
/** كشف الترميز: UTF-16 (BOM ولا أصفار متبادلة) / UTF-8 */
function decodeText(buf: Buffer): string {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  if (buf.length > 3 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString("utf16le");
  }
  // بلا BOM: إلا كان نص الملف أصفار فـ المواضع الفردية ⇒ UTF-16LE
  const probe = buf.subarray(0, Math.min(4000, buf.length));
  let zerosOdd = 0;
  for (let i = 1; i < probe.length; i += 2) if (probe[i] === 0) zerosOdd++;
  if (probe.length > 20 && zerosOdd / (probe.length / 2) > 0.6) return probe.toString("utf16le");
  return buf.toString("utf8");
}

export async function extractFileText(name: string, buf: Buffer): Promise<ExtractResult> {
  const e = ext(name);
  // RTF: كيتعرّف عليه بالسحر، حتى إلا كان امتدادو .doc
  if (buf.subarray(0, 5).toString("latin1") === "{\\rtf") {
    const raw = decodeText(buf);
    const t = cleanPlainText(
      raw
        .replace(/\\'([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\u(-?\d+)\??/g, (_m, d: string) => String.fromCharCode(((Number(d) + 65536) % 65536)))
        .replace(/\\[a-z]+-?\d* ?/gi, " ")
        .replace(/[{}]/g, " "),
    );
    return { text: t, kind: "rtf", chars: t.length, quality: textQuality(t) };
  }
  const isPdfMagic = buf.subarray(0, 4).toString("latin1") === "%PDF";
  const isZip = ZIP_MAGIC.every((b, i) => buf[i] === b);
  const isOle = OLE_MAGIC.every((b, i) => buf[i] === b);

  // 1) PDF
  if (e === "pdf" || isPdfMagic) {
    return await pdfExtract(buf); // عمرها ما كترمي exception (عندها محرك احتياطي)
  }

  // 2) الصيغ المبنية على ZIP
  let zipErr = "";
  if (isZip || ["docx", "pptx", "xlsx", "ods", "epub", "zip", "apk", "jar"].includes(e)) {
    try {
      return await zipExtract(buf, name);
    } catch (err) {
      zipErr = String((err as Error)?.message ?? err).slice(0, 100);
    }
  }

  // 3) نصوص عادية / كود / CSV / HTML / RTF
  if (TEXT_EXT.has(e) || e === "rtf" || e === "") {
    const raw = decodeText(buf);
    if (e === "rtf") {
      const t = cleanPlainText(
        raw
          .replace(/\\'([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
          .replace(/\\u(-?\d+)\??/g, (_m, d: string) => String.fromCharCode(((Number(d) + 65536) % 65536)))
          .replace(/\\[a-z]+-?\d* ?/gi, " ")
          .replace(/[{}]/g, " "),
      );
      return { text: t, kind: "rtf", chars: t.length, quality: textQuality(t) };
    }
    const t = cleanPlainText(raw);
    return { text: t, kind: "text", chars: t.length, quality: textQuality(t) };
  }

  // 4) OLE قديم (doc/xls/ppt)
  if (isOle || ["doc", "xls", "ppt"].includes(e)) {
    const t = oleStrings(buf);
    return {
      text: t,
      kind: e || "ole",
      chars: t.length,
      quality: textQuality(t),
      note: "صيغة قديمة (DOC/XLS/PPT): النص المستخرج ممكن يكون جزئي — الأفضل نحوّلو لـ DOCX/PDF.",
    };
  }

  // 5) احتياط: نحاول UTF-8، و إلا كان نص مقروء نستعملوه
  const raw = decodeText(buf);
  const printable =
    (raw.match(/[\p{L}\p{N}\s.,;:!?()\-\[\]{}"'@#$%&*+=<>\/\\|_~`]/gu) ?? []).length /
    Math.max(1, raw.length);
  if (printable > 0.7) {
    const t = cleanPlainText(raw);
    return { text: t, kind: "text", chars: t.length, quality: textQuality(t) };
  }
  return {
    text: "",
    kind: "binary",
    chars: 0,
    quality: 0,
    note: zipErr ? `فشل فك الملف: ${zipErr}` : "صيغة غير مدعومة نصياً (ممكن تكون صورة ولا ملف مضغوط خاص).",
  };
}
