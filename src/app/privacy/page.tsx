import type { Metadata } from "next";
import type { CSSProperties } from "react";

export const metadata: Metadata = {
  title: "سياسة الخصوصية — Nova AI",
  description: "كيفاش Nova AI كيجمع وكيستعمل ويحمي معلوماتك.",
};

const wrap: CSSProperties = {
  maxWidth: 780,
  margin: "0 auto",
  padding: "28px 18px 64px",
  lineHeight: 1.85,
  fontFamily: "system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif",
  color: "#e8ecf5",
  background: "#0b0f19",
  direction: "rtl",
};
const h1: CSSProperties = { fontSize: 26, margin: "0 0 6px", fontWeight: 800 };
const h2: CSSProperties = { fontSize: 19, margin: "26px 0 8px", fontWeight: 700, color: "#9fb4ff" };
const p: CSSProperties = { margin: "0 0 10px", fontSize: 15 };
const li: CSSProperties = { margin: "0 0 6px", fontSize: 15 };
const muted: CSSProperties = { fontSize: 13, color: "#8b97ad" };

export default function PrivacyPage() {
  return (
    <main style={wrap}>
      <h1 style={h1}>سياسة الخصوصية — Nova AI</h1>
      <p style={muted}>آخر تحديث: 21 ديسمبر 2026</p>

      <h2 style={h2}>1. شنو كنجمعو</h2>
      <ul style={{ paddingInlineStart: 22 }}>
        <li style={li}>معلومات الحساب: الاسم، البريد الإلكتروني، وكلمة السر (مشفّرة — ما كنشوفوهاش).</li>
        <li style={li}>المحادثات: النصوص اللي كتكتبها وردود المساعد، باش تقدر ترجع لهم فـ السجل.</li>
        <li style={li}>إعداداتك: اللغة، المظهر، طول الجواب، وذاكرة التصحيحات الخاصة بك.</li>
        <li style={li}>بيانات تقنية: نوع المتصفح والجهاز وأخطاء التشغيل (بلا ما نتبعوك فـ مواقع أخرى).</li>
      </ul>

      <h2 style={h2}>2. كيفاش كنستعملوها</h2>
      <ul style={{ paddingInlineStart: 22 }}>
        <li style={li}>باش نجاوبو على أسئلتك ونحفظو سجلك.</li>
        <li style={li}>باش نحسّنو دقة الأجوبة (التصحيحات اللي كتديرها كترجع فـ حسابك أنت فقط).</li>
        <li style={li}>باش نحميو الخدمة من الاستعمال المسيء ومن الاختراق.</li>
      </ul>
      <p style={p}>ما كنبيعوش معلوماتك، وما كنشاركوهاش مع مُعلنين بشكل شخصي.</p>

      <h2 style={h2}>3. مع شكون كنشاركو</h2>
      <ul style={{ paddingInlineStart: 22 }}>
        <li style={li}>
          مزوّدو الذكاء الاصطناعي (بحال Groq، OpenRouter، Mistral، Cohere، NVIDIA، Google): كيوصلهم نص سؤالك باش
          يولّدو الجواب. ما كياخدوش حسابك.
        </li>
        <li style={li}>
          مصادر المعرفة العمومية (ويكيبيديا، PubMed، Open-Meteo، OpenStreetMap، البنك الدولي، alquran.cloud…): كنبعثو
          لهم كلمات البحث فقط، باش نجيبو معلومات موثوقة.
        </li>
        <li style={li}>قاعدة البيانات والاستضافة: Vercel + Neon (تخزين آمن ومشفّر فـ النقل).</li>
        <li style={li}>الإعلانات: إذا ظهرت إعلانات، كنستعملو AdMob (Google) — شوف القسم 6.</li>
      </ul>

      <h2 style={h2}>4. قداش كنحفظو</h2>
      <p style={p}>
        المحادثات كتبع حسابك حتى تحيدها ولا تحيد الحساب. كي تحيد الحساب، كل المحادثات والذاكرة والتصحيحات كيتمسحو
        نهائياً من قاعدة البيانات (بلا نسخ احتياطية دائمة).
      </p>

      <h2 style={h2}>5. حقوقك</h2>
      <ul style={{ paddingInlineStart: 22 }}>
        <li style={li}>تحميل نسخة من محادثاتك (زر التصدير فـ التطبيق).</li>
        <li style={li}>حذف أي محادثة ولا الحساب كامل (من الإعدادات → حذف الحساب).</li>
        <li style={li}>طلب تصحيح ولا حذف أي معلومة: راسلنا على البريد فـ الأسفل.</li>
      </ul>

      <h2 style={h2}>6. الإعلانات (AdMob)</h2>
      <p style={p}>
        إذا كانت النسخة اللي كتستعمل فيها إعلانات، كتستعمل Google AdMob. AdMob كيقدر يجمع معرّف الإعلان والجهاز
        باش يبانو إعلانات مناسبة. ما كنقدموش لمعلنين محتوى محادثاتك. فـ الإعدادات تقدر تمنع الإعلانات المخصّصة.
      </p>

      <h2 style={h2}>7. الأطفال</h2>
      <p style={p}>الخدمة ماشي موجهة للأطفال تحت 13 عام. ما كنجمعوش معلومات منهم عن قصد.</p>

      <h2 style={h2}>8. الأمان</h2>
      <p style={p}>
        الاتصال مشفّر (HTTPS)، كلمات السر مشفّرة، والوصول لقاعدة البيانات محدود. حتى مع هادا، ماكاينش نظام آمن 100%
        — ما تكتبش معلومات حساسة بحال أرقام البطاقات البنكية ولا كلمات السر.
      </p>

      <h2 style={h2}>9. تواصل</h2>
      <p style={p}>
        أي سؤال على الخصوصية: <strong>novaai5634@gmail.com</strong>
      </p>

      <hr style={{ border: 0, borderTop: "1px solid #1e2637", margin: "34px 0 18px" }} />

      <h2 style={h2}>Privacy Policy (English summary)</h2>
      <p style={{ ...p, direction: "ltr", textAlign: "left" }}>
        Nova AI stores your account details (name, email, hashed password) and your conversations so you can revisit
        them. Your messages are sent to third-party AI providers only to generate answers; public knowledge APIs
        receive search keywords only. We do not sell your data. You can export or permanently delete your data at any
        time from Settings. If ads are shown, Google AdMob may collect an advertising identifier; ad personalization
        can be disabled in Settings. Not directed to children under 13. Contact: novaai5634@gmail.com
      </p>
    </main>
  );
}
