# نظام تدريب/تقييم Nova AI — بالصح

هنا ثلاثة مستويات. المستوى 1 و 2 كيخدمو **مجاناً ودابا**. المستوى 3 هو التدريب الحقيقي ويحتاج GPU.

## المستوى 1 — ذاكرة (RAG) ✅ كاين فـ التطبيق
التصحيح من 👎 كيتحفظ فـ `ai_learnings` خاص بحسابك وكيترجع فسؤال مشابه.
**ملاحظة إصلاح:** تأكد أن `005_fixes.sql` متنفّذ (CASCADE)، وأن كود الاسترجاع كيتفلتر
`WHERE user_id = $1` بلا استثناء.

## المستوى 2 — قياس الدقة (التقييم) — مجاني
```bash
# 1) خذ الـ cookie من المتصفح بعد تسجيل الدخول
#    DevTools → Application → Cookies → اسم كوكي الجلسة
NOVA_BASE_URL=https://nova-ai-omega-steel.vercel.app \
NOVA_COOKIE="<اسم_الكوكي>=<القيمة>" \
node training/run-eval.mjs
```
- 30 سؤال معروف الجواب فـ `evals/questions.jsonl` (رياضيات، كود، وقائع، دارجة، صدق، أمان، حقن تعليمات).
- كيطلع تقرير: نسبة النجاح، متوسط الزمن، والتفصيل حسب المحور، وسطر لكل فشل.
- الهدف: **≥80%** وإلا السكريبت كيرجع exit 1.

### التشغيل التلقائي على GitHub
`training/.github/workflows/eval.yml` كيخدم كل اثنين. حطّ:
- Variable: `NOVA_BASE_URL`
- Secret: `NOVA_COOKIE`

> ⚠️ الكوكي كينتهي. بدّلو كل مرة، ولا دير حساب تقني بكوكي طويل الأمد.

## المستوى 3 — تدريب حقيقي (LoRA) — يحتاج GPU
```bash
# تصدير البيانات من Neon
DATABASE_URL="postgresql://..." node training/export-dataset.mjs

# تدريب على GPU (Colab Pro / RunPod / RTX 4090)
pip install -r training/finetune/requirements.txt
python training/finetune/train_lora.py --data data/train.jsonl --out out/nova-lora
```

- النموذج الأساس: `Qwen/Qwen2.5-7B-Instruct` (كيبدلو فـ `--base`).
- كيحتاج **500+ مثال** باش يبان فرق. أقل من هكدا = ما يستاهلش.
- بعد التدريب: ترفعو لـ Hugging Face وتستعملو عبر API، ولا تحوّلو GGUF و تشغّلو فـ Ollama.
- هذا كيبدّل **أوزان نسختك** فقط. Groq/Claude/OpenRouter ما كيتدرّبوش — هذوك APIs مغلقة.

## الحدود بصراحة
- تقييم بـ 30 سؤال كيعطيك مؤشر، ماشي ضمان. زيد أسئلة من مجالك الحقيقي.
- الذاكرة (RAG) كتحسّن التخصيص، ما كتحسّنش «فهم» النموذج.
- fine-tuning على بيانات فيها أخطاء كيزرع الأخطاء. راجع البيانات قبل التدريب.
