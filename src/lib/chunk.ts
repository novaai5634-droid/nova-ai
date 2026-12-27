/**
 * chunk.ts — تقطيع النصوص الطويلة (وضع المستندات: تحليل عشرات الصفحات بموديل صغير)
 * دوال نقية 100% (بلا شبكة) ⇒ كتتجرّب محلياً بسهولة.
 */

export type Chunk = { index: number; text: string; chars: number };

/** كتقطّع النص لأجزاء بحجم أقصى، و كتحاول تقطع على حدود الجمل/الفقرات */
export function chunkText(raw: string, maxChars = 6000, maxChunks = 40): Chunk[] {
  const text = (raw || "").replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
  if (!text) return [];
  if (text.length <= maxChars) return [{ index: 1, text, chars: text.length }];

  const chunks: Chunk[] = [];
  let cursor = 0;
  while (cursor < text.length && chunks.length < maxChunks) {
    let end = Math.min(cursor + maxChars, text.length);
    if (end < text.length) {
      // نقلبو على أقرب فاصل جملة/فقرة داخل آخر 25% من الجزء
      const window = text.slice(cursor + Math.floor(maxChars * 0.75), end);
      const breakAt = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("؟ "),
        window.lastIndexOf("! "),
        window.lastIndexOf("؛"),
      );
      if (breakAt > 0) end = cursor + Math.floor(maxChars * 0.75) + breakAt + 1;
    }
    const piece = text.slice(cursor, end).trim();
    if (piece) chunks.push({ index: chunks.length + 1, text: piece, chars: piece.length });
    cursor = end;
  }
  return chunks;
}

/** هل النص طويل كفاية باش يمشي لوضع المستندات؟ */
export function isLongDocument(text: string, threshold = 7000): boolean {
  return (text || "").length >= threshold;
}

/** معلومات مختصرة على التقطيع (للتشخيص) */
export function chunkStats(raw: string, maxChars = 6000): { chunks: number; chars: number; truncated: boolean } {
  const total = (raw || "").length;
  const cs = chunkText(raw, maxChars);
  const covered = cs.reduce((s, c) => s + c.chars, 0);
  const tolerance = Math.max(80, Math.floor(total * 0.02));
  return { chunks: cs.length, chars: total, truncated: covered < total - tolerance };
}
