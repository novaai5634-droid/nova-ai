import type { ChatMsg } from "./ai";

/**
 * nova54: تقليم التاريخ قبل ما نصيفطوه للمزوّد.
 * قبل: 12 رسالة × 6000 حرف = حتى 72,000 حرف فـ كل طلب (≈25k توكن مدخلات!)
 * دابا: 8 رسائل، 2500 حرف للرسالة، و سقف عام 12,000 حرف (≈4k توكن).
 * الغلاف كيتقصّ من الأقدم ⇒ آخر 4 رسائل (السياق اللي كيهم) كيبقاو دايماً كاملين.
 */
export const HISTORY_MAX_MESSAGES = 8;
const HISTORY_MAX_CHARS_PER_MSG = 2_500;
const HISTORY_MAX_TOTAL_CHARS = 12_000;

export function trimHistory(history: ChatMsg[]): ChatMsg[] {
  const slice = history.slice(-HISTORY_MAX_MESSAGES).map((m) => ({
    role: m.role,
    content: m.content.length > HISTORY_MAX_CHARS_PER_MSG
      ? `${m.content.slice(0, HISTORY_MAX_CHARS_PER_MSG)}\n… [مقتطف]`
      : m.content,
  }));
  let total = slice.reduce((n, m) => n + m.content.length, 0);
  // كنحيدو من الأقدم حتى نوصلو للسقف، بشرط نخلّيو آخر رسالتين
  while (total > HISTORY_MAX_TOTAL_CHARS && slice.length > 2) {
    total -= slice[0].content.length;
    slice.shift();
  }
  return slice;
}

