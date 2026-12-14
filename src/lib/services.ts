export type ServiceOptionChoice = { id: string; label: string };
export type ServiceOption = { key: string; label: string; choices: ServiceOptionChoice[] };

export type Service = {
  id: string;
  icon: string;
  name: string;
  tagline: string;
  gradient: string;
  placeholder: string;
  suggestions: string[];
  options?: ServiceOption[];
};

const LANGS: ServiceOptionChoice[] = [
  { id: "darija", label: "الدارجة" },
  { id: "ar", label: "العربية" },
  { id: "en", label: "الإنجليزية" },
  { id: "fr", label: "الفرنسية" },
  { id: "es", label: "الإسبانية" },
  { id: "de", label: "الألمانية" },
  { id: "tr", label: "التركية" },
  { id: "it", label: "الإيطالية" },
];

export const SERVICES: Service[] = [
  {
    id: "chat",
    icon: "💬",
    name: "دردشة",
    tagline: "هضر معايا على أي موضوع",
    gradient: "from-blue-500 to-cyan-500",
    placeholder: "سولني أي حاجة...",
    suggestions: [
      "علمني شنو الفرق بين HTTP و HTTPS بأسلوب بسيط",
      "كتبلي قصة قصيرة على واحد سافر للمريخ",
      "عطيني 5 أفكار باش نرتّب وقتي",
    ],
  },
  {
    id: "food",
    icon: "🍳",
    name: "ماكلة",
    tagline: "وصفات، تخطيط وجبات، وسعرات",
    gradient: "from-orange-500 to-amber-500",
    placeholder: "شنو تحب تطيب اليوم؟",
    suggestions: [
      "عطيني وصفة كسكس بالخضر للمبتدئين",
      "عندي دجاج و بطاطا و بصل، اقترحلي 3 وصفات",
      "ديرلي خطة وجبات لـ 3 أيام",
    ],
    options: [
      {
        key: "mode",
        label: "النمط",
        choices: [
          { id: "recipe", label: "وصفة" },
          { id: "fridge", label: "فيس فرنو" },
          { id: "plan", label: "خطة وجبات" },
          { id: "calories", label: "سعرات" },
          { id: "swap", label: "بدائل" },
        ],
      },
    ],
  },
  {
    id: "code",
    icon: "💻",
    name: "كود",
    tagline: "اكتب، اشرح، صلّح، وحسّن الكود",
    gradient: "from-emerald-500 to-teal-500",
    placeholder: "أكتب / أشرح / أصلح الكود ديالك...",
    suggestions: [
      "اكتب دالة JavaScript تلقى العناصر المكررة فـ array",
      "شرحلي شنو هوما React hooks بسطر لكل واحد",
      "صلحلي هاد الكود: const x = [1,2].map(i => i* )",
    ],
    options: [
      {
        key: "mode",
        label: "النمط",
        choices: [
          { id: "write", label: "اكتب" },
          { id: "explain", label: "اشرح" },
          { id: "fix", label: "صلّح" },
          { id: "improve", label: "حسّن" },
          { id: "convert", label: "حوّل" },
        ],
      },
    ],
  },
  {
    id: "search",
    icon: "🔎",
    name: "بحث",
    tagline: "نتائج من الويب مع مصادر",
    gradient: "from-sky-500 to-cyan-600",
    placeholder: "السؤال اللي بغيتي تقلب عليه فالويب...",
    suggestions: [
      "شنو أحسن تليفون فالسوق فـ 2025؟",
      "آخر الأخبار على الطاقة الشمسية",
      "تاريخ بناء أهرامات الجيزة",
    ],
  },
  {
    id: "text",
    icon: "✍️",
    name: "كتابة",
    tagline: "اكتب، لخّص، صحّح، وكتب إيميلات",
    gradient: "from-pink-500 to-rose-500",
    placeholder: "شنو تحب نكتب لك؟",
    suggestions: [
      "اكتب إيميل مهني باش نطلب فيه رخصة",
      "لخّص هاد النص فـ 3 نقاط",
      "أعد صياغة هاد الفقرة بأسلوب ودّي",
    ],
    options: [
      {
        key: "mode",
        label: "النمط",
        choices: [
          { id: "write", label: "اكتب" },
          { id: "summarize", label: "لخّص" },
          { id: "rewrite", label: "أعد الصياغة" },
          { id: "proofread", label: "صحّح" },
          { id: "email", label: "إيميل" },
          { id: "social", label: "بوسطات" },
          { id: "expand", label: "وسّع" },
        ],
      },
    ],
  },
  {
    id: "translate",
    icon: "🌐",
    name: "ترجمة",
    tagline: "ترجمة طبيعية لـ 8 لغات",
    gradient: "from-cyan-500 to-blue-600",
    placeholder: "اكتب النص اللي تحب تترجمو...",
    suggestions: [
      "ترجم هاد الجملة للإنجليزية",
      "ترجم النص للفرنسية",
      "ترجم للدارجة",
    ],
    options: [
      {
        key: "to",
        label: "لـ",
        choices: LANGS,
      },
    ],
  },
  {
    id: "travel",
    icon: "✈️",
    name: "سفر",
    tagline: "برامج، بلايص، وميزانية",
    gradient: "from-teal-500 to-emerald-500",
    placeholder: "وقال مدينة تحب تسافر ليها؟",
    suggestions: [
      "ديرلي برنامج 3 أيام لإسطنبول",
      "نصائح للسفر لليابان بالميزانية",
      "بلايص لازم تزور فمراكش",
    ],
  },
  {
    id: "health",
    icon: "💪",
    name: "صحة",
    tagline: "تمرين، تغذية، ونمط حياة",
    gradient: "from-green-500 to-emerald-500",
    placeholder: "سؤالك على الصحة والرياضة...",
    suggestions: [
      "عطيني برنامج تمارين منزلي 15 دقيقة",
      "شنو أحسن وجبة من بعد التمرين؟",
      "نصائح باش ننام مليح",
    ],
  },
  {
    id: "learn",
    icon: "📚",
    name: "تعلّم",
    tagline: "اشرح، اختبر، وخطّط للقراية",
    gradient: "from-sky-500 to-blue-600",
    placeholder: "شنو بغيتي تقرا؟",
    suggestions: [
      "شرحلي شنو هية الذكاء الاصطناعي بأسلوب بسيط",
      "ديرلي اختبار صغير على الأساس ديال الرياضيات",
      "ديرلي خطة لقراية الإنجليزية فـ شهر",
    ],
    options: [
      {
        key: "mode",
        label: "النمط",
        choices: [
          { id: "explain", label: "اشرح" },
          { id: "quiz", label: "اختبار" },
          { id: "plan", label: "خطة" },
          { id: "eli5", label: "بسيط" },
        ],
      },
    ],
  },
];

export const SERVICE_MAP: Record<string, Service> = Object.fromEntries(
  SERVICES.map((s) => [s.id, s]),
);
