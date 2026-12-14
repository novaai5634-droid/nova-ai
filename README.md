# Nova AI 🤖

مساعد ذكي متعدد الخدمات مبني بـ **Next.js 16 (App Router) + React 19 + Tailwind CSS v4 + Drizzle ORM + PostgreSQL**.
الخدمات: دردشة، ماكلة/طبخ، برمجة، بحث فالويب، كتابة، ترجمة، سفر، صحة، وتعلّم — الكل بالدارية وبكل اللغات.

> البراند (`Nova AI`) والتصميم (ثيم فاتح + ألوان أزرق/سماوي) تم تغييرهم من النسخة الأصلية «كشكول».

## ⚡ تشغيل محلي

```bash
npm install
cp .env.example .env        # عمّر DATABASE_URL (و AI_* كان بغيتي)
npm run db:push             # ينشئ الجداول فـ Postgres (conversations + messages)
npm run dev                 # http://localhost:3000
```

بدون `AI_BASE_URL/AI_API_KEY/AI_MODEL`، التطبيق يخدم بالمجاني عبر **Pollinations** (بلا كلي، محدود بال速率).

## 🚀 النشر على Vercel (الأسهل لـ Next.js)

1. ادّير حساب على [vercel.com](https://vercel.com) واربط GitHub (ولا ارفع المشروع مباشرة).
2. جديد Project ← اختار الريپو. الإعدادات تتعرف تلقائياً (Next.js).
3. **متغيرات البيئة** (Project → Settings → Environment Variables):
   - `DATABASE_URL` ← خذها من أسفله (Neon/Supabase).
4. **قاعدة البيانات**: أنشئ قاعدة Postgres (مجانية) عبر:
   - [Neon](https://neon.tech) ولا [Supabase](https://supabase.com) ← خذ `DATABASE_URL` ديالها.
   - من بعد نفّذ الميغراسيون: `npm run db:push` (محلياً، بـ `DATABASE_URL` مضبوط).
5. **Deploy** ← Vercel يعطيك域名/رابط `.vercel.app` جاهز فالويب ✅

> ملاحظة: `maxDuration = 300` فـ `app/api/chat/route.ts` يعطي وقت كافي للطلبات الطويلة على Vercel Pro/Hobby.

## 🗄️ قاعدة البيانات

- الجداول: `conversations` و `messages` (أنظر `src/db/schema.ts`).
- الإندكسات على `client_id` و `conversation_id` باش القراية تكون سريعة.
- الميغراسيون: `npm run db:push` (يدير `drizzle-kit push`).

## 📁 البنية

```
src/
  app/
    layout.tsx, page.tsx, globals.css
    api/
      chat/route.ts                 # POST: المحادثة
      conversations/route.ts        # GET: السجل
      conversations/[id]/route.ts    # GET/DELETE: محادثة واحدة
      health/route.ts               # GET: فحص قاعدة البيانات
  components/  ChatApp.tsx, Logo.tsx, Markdown.tsx
  lib/        ai.ts, search.ts, prompts.ts, services.ts
  db/         index.ts (اتصال), schema.ts (الجداول)
```

## 🔧 تخصيص

- **الخدمات والتدرّجات**: `src/lib/services.ts`.
- **برومپتات الذكاء**: `src/lib/prompts.ts`.
- **الثيم**: `src/app/globals.css` (`.bg-aurora`, `.md`, `.dot`) + ألوان Tailwind فـ المكومپونونات.
