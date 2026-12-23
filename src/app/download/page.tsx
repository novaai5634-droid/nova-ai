/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "تحميل Nova AI — نسخة أندرويد",
  description: "حمّل تطبيق Nova AI للأندرويد مباشرة (APK) — نسخة 1.7.1",
};

export default function DownloadPage() {
  return (
    <main className="min-h-dvh bg-aurora px-5 py-10 text-slate-900 dark:text-slate-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html:
            '{"@context":"https://schema.org","@type":"SoftwareApplication","name":"Nova AI","alternateName":"Nova AI — ذكاء اصطناعي بالدارجة","operatingSystem":"Android 7.0+","applicationCategory":"ProductivityApplication","inLanguage":["ar","fr","en"],"softwareVersion":"1.7.1","fileSize":"4.61 MB","offers":{"@type":"Offer","price":"0","priceCurrency":"USD"},"downloadUrl":"https://nova-ai-omega-steel.vercel.app/download/nova-ai-1.7.1.apk","installUrl":"https://nova-ai-omega-steel.vercel.app/download","url":"https://nova-ai-omega-steel.vercel.app","publisher":{"@type":"Organization","name":"Nova AI"},"description":"مساعد ذكاء اصطناعي بالدارجة و العربية: دردشة، كتابة، ترجمة، تلخيص و رسم صور."}',
        }}
      />
      <div className="mx-auto max-w-md">
        <div className="rounded-3xl glass-panel p-6 text-center">
          <img
            src="/icons/icon-192.png"
            alt="Nova AI"
            width={96}
            height={96}
            className="mx-auto rounded-2xl"
          />
          <h1 className="mt-4 text-2xl font-extrabold">Nova AI</h1>
          <p className="mt-1 text-sm opacity-70">النسخة 1.7.1 · تطبيق أندرويد أصلي · أندرويد 7+</p>
          <a
            href="/download/nova-ai-1.7.1.apk"
            download
            className="mt-6 block rounded-2xl bg-gradient-to-r from-violet-600 to-cyan-500 px-6 py-4 text-lg font-bold text-white"
          >
            حمّل التطبيق (APK)
          </a>
          <p className="mt-3 text-xs opacity-60">مباشرة من الموقع الرسمي — بلا متجر</p>
        </div>

        <div className="mt-5 rounded-3xl glass-card p-5 text-sm leading-7">
          <h2 className="mb-2 text-base font-bold">كيفاش تصبّطو؟</h2>
          <ol className="list-decimal space-y-1 ps-5">
            <li>اضغط الزر لفوق ونزّل الملف.</li>
            <li>افتح الملف من الإشعارات ولا من مجلد التنزيلات.</li>
            <li>إذا طلب «السماح بالتنصيب من هذا المصدر» → اسمح.</li>
            <li>إذا بان تحذير Play Protect → Install anyway (عادي، التطبيق ماشي فـ Play).</li>
          </ol>
        </div>

        <div className="mt-5 rounded-3xl glass-card p-5 text-xs leading-6 opacity-80">
          <p className="break-all">
            بصمة التوقيع (SHA-256): EF:39:6C:99:59:07:E0:5F:10:BB:33:42:D5:D0:10:F8:03:C0:0C:25:28:84:C4:4C:2E:30:FA:D7:B5:71:90:CA
          </p>
          <p className="mt-3">
            <a className="underline" href="/privacy">سياسة الخصوصية</a>
            {" · "}
            <a className="underline" href="/delete-data">حذف البيانات</a>
            {" · "}
            <a className="underline" href="/">فتح النسخة ويب</a>
          </p>
        </div>
      </div>
    </main>
  );
}
