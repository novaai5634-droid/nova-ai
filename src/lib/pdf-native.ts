/**
 * pdf-native.ts — محرّك PDF مكتوب من الصفر (بلا أي مكتبة، بلا node_modules).
 *
 * علاش: على Vercel، مكتبات PDF (pdfjs/pdf-parse) كتعتمد على ملفات خارجية/worker
 * و native canvas ⇒ كتفشل فـ الـ lambda. هاد الملف كيتجمّع مع البَندل ديال Next
 * دائماً، فكيلقى راسو موجود 100%.
 *
 * كيدير:
 *  1) قراءة كائنات PDF (عادية + داخل ObjStm).
 *  2) صفحات + /Contents + /Resources /Font.
 *  3) ToUnicode CMap (bfchar/bfrange) باش يترجم أكواد الخطوط للحروف (عربي/لاتيني).
 *  4) تفكيك محتوى الصفحة (Flate) و قراءة Tj / TJ / ' / " / Tf.
 */
import zlib from "node:zlib";

type PdfObj = { num: number; dict: string; stream?: Buffer };

const OBJ_RE = /(\d+)\s+(\d+)\s+obj\b/g;

function inflateAny(b: Buffer): Buffer | null {
  for (const fn of [zlib.inflateSync, zlib.inflateRawSync]) {
    try {
      return fn(b) as Buffer;
    } catch {
      /* نجربو اللي موراها */
    }
  }
  try {
    return zlib.unzipSync(b) as Buffer;
  } catch {
    return null;
  }
}


/** ASCII85 decode (كيتستعملو بزاف المولّدات: reportlab…) */
function ascii85(buf: Buffer): Buffer {
  const src = buf.toString("latin1").replace(/\s+/g, "").replace(/^<~/, "");
  const end = src.indexOf("~>");
  const body = end >= 0 ? src.slice(0, end) : src;
  const out: number[] = [];
  let group: number[] = [];
  for (const ch of body) {
    if (ch === "z" && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const v = ch.charCodeAt(0) - 33;
    if (v < 0 || v > 84) continue;
    group.push(v);
    if (group.length === 5) {
      let n = 0;
      for (const g of group) n = n * 85 + g;
      out.push((n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
      group = [];
    }
  }
  if (group.length > 1) {
    const pad = 5 - group.length;
    let n = 0;
    for (const g of [...group, ...Array(pad).fill(84)]) n = n * 85 + g;
    const bytes = [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
    out.push(...bytes.slice(0, 4 - pad));
  }
  return Buffer.from(out);
}

function asciiHex(buf: Buffer): Buffer {
  const hex = buf.toString("latin1").replace(/[^0-9A-Fa-f]/g, "");
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return Buffer.from(out);
}

/** كيدير كل الفلاتر اللي فـ /Filter بالترتيب */
export function decodeStream(data: Buffer, dict: string): Buffer {
  const f = /\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9]+)/.exec(dict)?.[1] ?? "";
  const names = [...f.matchAll(/\/([A-Za-z0-9]+)/g)].map((m) => m[1]!);
  let out = data;
  for (const n of names.length ? names : ["FlateDecode"]) {
    if (n === "FlateDecode" || n === "Fl") out = inflateAny(out) ?? out;
    else if (n === "ASCII85Decode" || n === "A85") out = ascii85(out);
    else if (n === "ASCIIHexDecode" || n === "AHx") out = asciiHex(out);
    else if (n === "Crypt") continue;
    else break;
  }
  return out;
}

/** كل الكائنات: العادية + اللي معبوطين داخل /ObjStm */
export function readObjects(buf: Buffer): Map<number, PdfObj> {
  const objs = new Map<number, PdfObj>();
  const latin = buf.toString("latin1");
  OBJ_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = OBJ_RE.exec(latin))) {
    const num = Number(m[1]);
    const bodyStart = m.index + m[0].length;
    const end = latin.indexOf("endobj", bodyStart);
    const bodyEnd = end < 0 ? Math.min(bodyStart + 4000, latin.length) : end;
    const dict = latin.slice(bodyStart, bodyEnd);
    const obj: PdfObj = { num, dict: dict.slice(0, 20000) };
    // stream جاي مورا الـdict، قبل endobj
    const sIdx = /\bstream\r?\n?/.exec(dict);
    if (sIdx) {
      let start = bodyStart + sIdx.index + sIdx[0].length;
      const eIdx = latin.indexOf("endstream", start);
      if (eIdx > start) obj.stream = buf.subarray(start, eIdx);
    }
    objs.set(num, obj);
  }

  // ObjStm: كائنات مضغوطة داخل تدفّق
  for (const o of Array.from(objs.values())) {
    if (!/\/Type\s*\/ObjStm/.test(o.dict) || !o.stream) continue;
    const data = decodeStream(o.stream, o.dict);
    const head = data.toString("latin1");
    const nMatch = /\/N\s+(\d+)/.exec(o.dict);
    const firstMatch = /\/First\s+(\d+)/.exec(o.dict);
    if (!nMatch || !firstMatch) continue;
    const n = Number(nMatch[1]);
    const first = Number(firstMatch[1]);
    const pairs: Array<[number, number]> = [];
    const re = /(\d+)\s+(\d+)/g;
    let pm: RegExpExecArray | null;
    while ((pm = re.exec(head.slice(0, first))) && pairs.length < n) {
      pairs.push([Number(pm[1]), Number(pm[2])]);
    }
    for (let i = 0; i < pairs.length; i++) {
      const [num, off] = pairs[i]!;
      const nextOff = i + 1 < pairs.length ? pairs[i + 1]![1] : head.length - first;
      const body = head.slice(first + off, first + nextOff);
      if (!objs.has(num)) objs.set(num, { num, dict: body.slice(0, 20000) });
    }
  }
  return objs;
}

/** كياخد البلوك اللي مورا `<<` حتى للـ`>>` المطابق (بلا regex هشّ) */
function balancedDict(src: string, from: number): string {
  let depth = 0;
  for (let i = from; i < src.length - 1; i++) {
    if (src[i] === "<" && src[i + 1] === "<") {
      depth++;
      i++;
    } else if (src[i] === ">" && src[i + 1] === ">") {
      depth--;
      i++;
      if (depth === 0) return src.slice(from, i + 1);
    }
  }
  return src.slice(from, from + 4000);
}

function refNum(dict: string, key: string): number | null {
  const m = new RegExp(`${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(dict);
  return m ? Number(m[1]) : null;
}

/** ToUnicode CMap: code ⇒ حرف */
function parseCMap(src: string): Map<number, string> {
  const map = new Map<number, string>();
  const hexToStr = (h: string) => {
    let out = "";
    for (let i = 0; i + 3 < h.length + 1 && i + 4 <= h.length; i += 4) {
      out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
    }
    return out;
  };
  // bfchar
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = bfcharRe.exec(src))) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let p: RegExpExecArray | null;
    while ((p = pairRe.exec(m[1]!))) {
      map.set(parseInt(p[1]!, 16), hexToStr(p[2]!));
    }
  }
  // bfrange
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(src))) {
    const body = m[1]!;
    const rowRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g;
    let r: RegExpExecArray | null;
    while ((r = rowRe.exec(body))) {
      const lo = parseInt(r[1]!, 16);
      const hi = parseInt(r[2]!, 16);
      if (hi < lo || hi - lo > 65_535) continue;
      if (r[3]) {
        const base = r[3];
        const baseVal = parseInt(base.slice(-4), 16);
        const prefix = base.length > 4 ? hexToStr(base.slice(0, -4)) : "";
        for (let c = lo; c <= hi; c++) {
          map.set(c, prefix + String.fromCharCode(baseVal + (c - lo)));
        }
      } else if (r[4]) {
        const items = r[4].match(/<([0-9A-Fa-f]+)>/g) ?? [];
        for (let i = 0; i < items.length && lo + i <= hi; i++) {
          map.set(lo + i, hexToStr(items[i]!.slice(1, -1)));
        }
      }
    }
  }
  return map;
}

type Font = { twoByte: boolean; cmap: Map<number, string> | null };

function readFont(objs: Map<number, PdfObj>, num: number | null): Font | null {
  if (num == null) return null;
  const o = objs.get(num);
  if (!o) return null;
  const isType0 = /\/Subtype\s*\/Type0/.test(o.dict);
  const tuNum = refNum(o.dict, "/ToUnicode");
  let cmap: Map<number, string> | null = null;
  if (tuNum != null) {
    const tu = objs.get(tuNum);
    if (tu?.stream) {
      const data = decodeStream(tu.stream, tu.dict);
      cmap = parseCMap(data.toString("latin1"));
      if (cmap.size === 0) cmap = null;
    }
  }
  return { twoByte: isType0, cmap };
}

function decodeStringBytes(bytes: number[], font: Font | null): string {
  let out = "";
  if (font?.twoByte) {
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i]! << 8) | bytes[i + 1]!;
      const ch = font.cmap?.get(code);
      out += ch ?? "";
    }
  } else {
    for (const b of bytes) {
      const ch = font?.cmap?.get(b);
      if (ch) out += ch;
      else if (b >= 32 && b < 127) out += String.fromCharCode(b);
      else if (font?.cmap) out += "";
      else out += new TextDecoder("windows-1252").decode(Uint8Array.from([b]));
    }
  }
  return out;
}

function unescapeLiteral(raw: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]!;
    if (c !== "\\") {
      out.push(raw.charCodeAt(i) & 0xff);
      continue;
    }
    const n = raw[++i];
    if (n == null) break;
    if (n === "n") out.push(10);
    else if (n === "r") out.push(13);
    else if (n === "t") out.push(9);
    else if (n === "b") out.push(8);
    else if (n === "f") out.push(12);
    else if (n === "\n") continue;
    else if (n === "\r") {
      if (raw[i + 1] === "\n") i++;
      continue;
    } else if (/[0-7]/.test(n)) {
      let oct = n;
      while (oct.length < 3 && /[0-7]/.test(raw[i + 1] ?? "")) oct += raw[++i];
      out.push(parseInt(oct, 8) & 0xff);
    } else out.push(n.charCodeAt(0) & 0xff);
  }
  return out;
}

function hexToBytes(hex: string): number[] {
  const clean = hex.replace(/[^0-9A-Fa-f]/g, "");
  const out: number[] = [];
  for (let i = 0; i + 1 < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
  return out;
}

const TOKEN_RE =
  /\/([A-Za-z0-9#_.+-]+)|\[((?:[^\[\]\\]|\\.)*)\]|\((?:\\[\s\S]|[^\\()])*\)|<([0-9A-Fa-f\s]*)>|(-?\d*\.?\d+)|([A-Za-z'"*]+)/g;

/** كيحيد الصور المدمجة (BI … ID <bytes> EI) — كيقلب على EI اللي محاطة بمسافات */
function stripInlineImages(src: string): string {
  let out = "";
  let i = 0;
  const eiRe = /\sEI(?=\s|$)/g;
  while (i < src.length) {
    const bi = src.indexOf("BI", i);
    if (bi < 0) {
      out += src.slice(i);
      break;
    }
    const before = bi === 0 ? " " : src[bi - 1]!;
    if (!/\s/.test(before)) {
      out += src.slice(i, bi + 2);
      i = bi + 2;
      continue;
    }
    const idIdx = src.indexOf("ID", bi);
    if (idIdx < 0 || idIdx - bi > 400) {
      out += src.slice(i, bi + 2);
      i = bi + 2;
      continue;
    }
    const dataStart = idIdx + 3;
    eiRe.lastIndex = dataStart;
    const mm = eiRe.exec(src);
    const fallback = src.indexOf("EI", dataStart);
    const ei = mm ? mm.index + 1 : fallback;
    out += src.slice(i, bi);
    i = ei < 0 ? src.length : ei + 2;
  }
  return out;
}

/** كيحيد السطور اللي هي ضجيج بايتات (ماشي نص) */
export function dropGarbageLines(text: string): string {
  const keep: string[] = [];
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    const good = (t.match(/[\p{L}\p{N}\s.,:;!?()\-'"·«»%\/\u060C\u061B]/gu) ?? []).length;
    const words = (t.match(/[\p{L}\u0600-\u06FF]{2,}/gu) ?? []).length;
    if (good / t.length >= 0.8 && words >= 1) keep.push(line);
  }
  return keep.join("\n");
}

/** واش هاد القطعة نص معقول (ماشي بايتات صورة/ضجيج) */
function plausiblePiece(piece: string): boolean {
  const t = piece.trim();
  if (!t) return false;
  if (t.length < 1) return false;
  if (t.length > 400 && !/\s/.test(t)) return false; // سلسلة طويلة بلا مسافات = بايتات
  const good = (t.match(/[\p{L}\p{N}\s.,:;!?()\-'"·«»%\/\u060C\u061B]/gu) ?? []).length;
  return good / t.length >= 0.8;
}

function extractFromContent(
  content: string,
  fonts: Map<string, Font>,
  fallbackFont: Font | null,
): string {
  const out: string[] = [];
  let current: Font | null = fallbackFont;
  let inText = true; // إلا ما كانش BT/ET أصلاً كنقبلو كلشي
  const stack: string[] = [];
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(content))) {
    const [tok, name, arr, hex, num, op] = m;
    if (name) {
      stack.push(`/${name}`);
      if (stack.length > 6) stack.shift();
    } else if (arr) {
      // TJ: كنقراو غير السلاسل، و الرقم الكبير كيعني مسافة
      let piece = "";
      const inner = arr.match(/\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]*>|-?\d*\.?\d+/g) ?? [];
      for (const item of inner) {
        if (item.startsWith("(")) piece += decodeStringBytes(unescapeLiteral(item.slice(1, -1)), current);
        else if (item.startsWith("<")) piece += decodeStringBytes(hexToBytes(item.slice(1, -1)), current);
        else if (Number(item) < -220 && piece && !piece.endsWith(" ")) piece += " ";
      }
      if (inText && plausiblePiece(piece)) out.push(piece);
      stack.length = 0;
    } else if (tok.startsWith("(")) {
      // سلسلة عادية (…): Tj / ' / "
      const piece = decodeStringBytes(unescapeLiteral(tok.slice(1, -1)), current);
      if (inText && plausiblePiece(piece)) out.push(piece);
      stack.length = 0;
    } else if (hex !== undefined && tok.startsWith("<")) {
      const piece = decodeStringBytes(hexToBytes(hex), current);
      if (inText && plausiblePiece(piece)) out.push(piece);
      stack.length = 0;
    } else if (num !== undefined) {
      stack.push(num);
      if (stack.length > 6) stack.shift();
    } else if (op) {
      if (op === "BT") inText = true;
      else if (op === "ET") {
        inText = false;
        out.push(" ");
      }
      else if (op === "Tf") {
        const fontName = [...stack].reverse().find((s) => s.startsWith("/"));
        if (fontName) current = fonts.get(fontName.slice(1)) ?? fallbackFont;
      } else if (op === "Tj") {
        const last = out.length - 1;
        // السلسلة سبقات فـ out؛ Tj ما كيزيدش حاجة
        void last;
      } else if (op === "Td" || op === "TD") {
        // Td كتستعمل حتى وسط السطر (كلمة بكلمة) ⇒ مسافة ماشي سطر جديد
        out.push(" ");
      } else if (op === "T*" || op === "'" || op === '"') {
        out.push("\n");
      }
      stack.length = 0;
    }
  }
  return out.join("");
}

/** واش الـPDF فيه طبقة نص أصلاً (BT + Tj/TJ فـ شي content stream)؟ */
export function pdfHasTextLayer(buf: Buffer): boolean {
  const objs = readObjects(buf);
  for (const o of objs.values()) {
    if (!o.stream) continue;
    if (!/\/Contents|\/Length/.test(o.dict) && !o.dict.includes("<<")) continue;
    let data = o.stream;
    if (!/\bBT\b/.test(data.subarray(0, 200).toString("latin1"))) data = decodeStream(o.stream, o.dict);
    const head = data.subarray(0, 4000).toString("latin1");
    if (/\bBT\b/.test(head) && /\bT[jJ]\b/.test(head)) return true;
  }
  return false;
}

/** استخراج النص من PDF بلا أي مكتبة. كيرجع نص خام (بلا تنضيف). */
export function nativePdfText(buf: Buffer): { text: string; pages: number } {
  const objs = readObjects(buf);
  const pageObjs = Array.from(objs.values()).filter((o) => /\/Type\s*\/Page[^s]/.test(o.dict));

  const chunks: string[] = [];
  for (const page of pageObjs.length ? pageObjs : Array.from(objs.values())) {
    // موارد الصفحة (فونتات)
    const fonts = new Map<string, Font>();
    const resNum = refNum(page.dict, "/Resources");
    const resDict = resNum != null ? (objs.get(resNum)?.dict ?? "") : page.dict;
    // /Font ممكن تكون inline <<...>>، ولا مرجع غير مباشر، ولا داخل resources غير مباشرة
    let fontBlock = "";
    const fontDir = /\/Font\s+(\d+)\s+\d+\s+R/.exec(resDict);
    if (fontDir) {
      const direct = objs.get(Number(fontDir[1]))?.dict ?? "";
      // واش هادي خريطة أسماء (/F1 5 0 R) ولا فونت مباشر (فيه /BaseFont)؟
      if (/\/BaseFont|\/Subtype\s*\/(Type1|TrueType|Type0|CIDFont)/.test(direct)) {
        const f = readFont(objs, Number(fontDir[1]));
        if (f) {
          const nm = /\/Name\s*\/([A-Za-z0-9#_.+-]+)/.exec(direct)?.[1];
          fonts.set(nm ?? "F1", f);
        }
        fontBlock = "";
      } else {
        fontBlock = direct;
      }
    } else {
      const inlineAt = resDict.search(/\/Font\s*<</);
      if (inlineAt >= 0) {
        const open = resDict.indexOf("<<", inlineAt);
        fontBlock = balancedDict(resDict, open);
      }
    }
    const fontRe = /\/([A-Za-z0-9#_.+-]+)\s+(\d+)\s+\d+\s+R/g;
    let fm: RegExpExecArray | null;
    while ((fm = fontRe.exec(fontBlock))) {
      const f = readFont(objs, Number(fm[2]));
      if (f) fonts.set(fm[1]!, f);
    }
    const fallback = fonts.values().next().value ?? null;

    // محتوى الصفحة
    let contents = "";
    const arrRef = /\/Contents\s*\[([^\]]*)\]/.exec(page.dict);
    const singleRef = refNum(page.dict, "/Contents");
    const nums: number[] = arrRef
      ? (arrRef[1]!.match(/(\d+)\s+\d+\s+R/g) ?? []).map((s) => Number(s.split(/\s+/)[0]))
      : singleRef != null
        ? [singleRef]
        : [];
    for (const n of nums) {
      const o = objs.get(n);
      if (!o?.stream) continue;
      const data = decodeStream(o.stream, o.dict);
      contents += stripInlineImages(data.toString("latin1")) + "\n";
    }
    if (!contents) continue;
    chunks.push(extractFromContent(contents, fonts, fallback));
  }

  return { text: dropGarbageLines(chunks.join("\n\n")), pages: pageObjs.length };
}
