/**
 * file-text.ts — استخراج النص من **أي** صيغة ملف (سيرفر، بلا مفاتيح).
 * PDF · DOCX · DOC(جزئي) · PPTX · XLSX · ODS · CSV · TXT · MD · JSON · HTML · RTF ·
 * EPUB · SRT/VTT · الكود (js/ts/py/sql…) · و حتى الأرشيف ZIP (كيتفكّك و كيتقرا).
 */
import JSZip from "jszip";
import { PDFParse } from "pdf-parse";
import { normalizePdfText, textQuality } from "./pdf-text";

export type ExtractResult = {
  text: string;
  kind: string; // pdf | docx | pptx | xlsx | text | html | epub | zip | binary …
  pages?: number;
  chars: number;
  quality: number;
  note?: string;
};

const TEXT_EXT = new Set([
  "txt", "md", "markdown", "json", "jsonl", "csv", "tsv", "log", "xml", "yaml", "yml", "ini", "conf", "env",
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
      .replace(/<w:p[ >]/g, "\n<w:p ")
      .replace(/<a:p>/g, "\n")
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

async function pdfExtract(buf: Buffer): Promise<ExtractResult> {
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  const res = await parser.getText();
  await parser.destroy?.();
  const text = normalizePdfText(res?.text ?? "");
  return {
    text,
    kind: "pdf",
    pages: res?.total ?? 0,
    chars: text.length,
    quality: textQuality(text),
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
    if (files.some((f) => f === "content.xml" && f.endsWith("content.xml"))) return "ods";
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

  if (kindOf === "ods") {
    const xml = await zip.file("content.xml")!.async("string");
    const text = cleanPlainText(xml.replace(/<text:p[ >]/g, "\n<text:p ").replace(/<table:table-row/g, "\n<table:table-row"));
    return { text, kind: "ods", chars: text.length, quality: textQuality(text) };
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
export async function extractFileText(name: string, buf: Buffer): Promise<ExtractResult> {
  const e = ext(name);
  const isPdfMagic = buf.subarray(0, 4).toString("latin1") === "%PDF";
  const isZip = ZIP_MAGIC.every((b, i) => buf[i] === b);
  const isOle = OLE_MAGIC.every((b, i) => buf[i] === b);

  // 1) PDF
  if (e === "pdf" || isPdfMagic) {
    try {
      return await pdfExtract(buf);
    } catch (err) {
      const t = oleStrings(buf);
      return { text: t, kind: "pdf", chars: t.length, quality: textQuality(t), note: `PDF معقّد: ${String((err as Error)?.message ?? "").slice(0, 60)}` };
    }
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
    const raw = buf.toString("utf8");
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
  const raw = buf.toString("utf8");
  const printable = (raw.match(/[\p{L}\p{N}\s.,;:!?()\-]/gu) ?? []).length / Math.max(1, raw.length);
  if (printable > 0.85) {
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
