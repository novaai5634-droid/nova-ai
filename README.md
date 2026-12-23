# Nova AI — Android App (WebView + Native UI)

تطبيق أندرويد رسمي لـ **Nova AI** — مساعد ذكاء اصطناعي بالدارجة الجزائرية و العربية.

[⬇️ تحميل آخر نسخة (APK)](../../releases/latest)

---

## واش كيدير

- 💬 دردشة ذكية بالدارجة و العربية الفصحى
- ✍️ كتابة و تصحيح (رسائل إدارية، CV، منشورات)
- 🌍 ترجمة عربي ↔ دارجة ↔ فرنسي ↔ إنجليزي
- 🎨 رسم صور من وصف نصي
- 📄 تلخيص نصوص طويلة
- 📱 واجهة عربية RTL أصلية: شريط تنقّل سفلي، شاشة Offline، مشاركة، تحميل ملفات

## التحميل

| النسخة | الحجم | الرابط |
|---|---|---|
| 1.6.0 (versionCode 7) | 4.8 MB | [APK](../../releases/latest) |

- **minSdk:** 24 (Android 7.0) · **targetSdk:** 36 (Android 16)
- **Package:** `com.novaai.app`
- SHA-256 للـ APK: موجود فـ كل Release

## التقنية

- Java + AndroidX WebView (بلا أي مكتبة cultural خارجية)
- شريط تنقّل أصلي (رجوع · تحديث · جديد · مشاركة · الرئيسية)
- شاشة Offline أصلية كتعوّض صفحات الخطأ تاع المتصفّح
- دعم رفع/تحميل الملفات + الإعلانات (AdMob)

## الخصوصية

- [سياسة الخصوصية](https://nova-ai-omega-steel.vercel.app/privacy)
- [حذف الحساب و البيانات](https://nova-ai-omega-steel.vercel.app/delete-data)

## بناء الـ APK

```bash
echo "sdk.dir=/path/to/android-sdk" > local.properties
./gradlew :app:assembleRelease     # APK
./gradlew :app:bundleRelease       # AAB (Google Play)
```

> ⚠️ `nova-release.keystore` و `keystore.properties` **ما كيتدفعوش** للريبو أبداً (شوف `.gitignore`).

## المتاجر

Google Play · Huawei AppGallery · Xiaomi GetApps · Amazon Appstore · APKPure
