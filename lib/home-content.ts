// Home page structured content — data-driven rendering (v-for).
// Matches the visual and UX source of truth from Image 1.
// User-visible strings are { ar, en } pairs; render them with pick()
// from useLocale so they follow the site language.

import type { LText } from '~/composables/useLocale'

export interface HomeService {
  key: string
  title: LText
  description: LText
  category: LText
  icon: string
}

export const homeNavItems = [
  { label: { ar: 'الرئيسية', en: 'Home' }, href: '#hero' },
  { label: { ar: 'الخدمات', en: 'Services' }, href: '#services' },
  { label: { ar: 'المميزات', en: 'Features' }, href: '#why-us' },
  { label: { ar: 'البرامج التدريبية', en: 'Training Programs' }, href: '#training' },
  { label: { ar: 'لماذا تواصل؟', en: 'Why Tawasul?' }, href: '#why-us' },
  { label: { ar: 'الأسئلة الشائعة', en: 'FAQ' }, href: '#faq' },
  { label: { ar: 'المقالات', en: 'Articles' }, href: 'blog' },
  { label: { ar: 'اتصل بنا', en: 'Contact Us' }, href: '#contact' },
] as const

export const trustMetrics = [
  {
    value: '+500',
    title: 'جلسة استشارية ناجحة',
    sub: 'خلال العام الحالي بنسبة رضا عالية',
  },
  {
    value: '+50',
    title: 'استشاري ومعالج معتمد',
    sub: 'أطباء وأخصائيون ذوو كفاءة وخبرة',
  },
  {
    value: '+8',
    title: 'سنوات من التميز والعطاء',
    sub: 'في تقديم الخدمات النفسية والأسرية',
  },
  {
    value: '100%',
    title: 'خصوصية وسرية تامة',
    sub: 'وفق ميثاق الشرف الأخلاقي والمهني',
  },
] as const

export const homeServices: HomeService[] = [
  {
    key: 'psychological',
    title: { ar: 'الاستشارات النفسية', en: 'Psychological Counseling' },
    description: {
      ar: 'جلسات دعم نفسي فردية متخصصة لمواجهة نوبات القلق، الاكتئاب، الضغوط النفسية الحادة، وتطوير المرونة النفسية.',
      en: 'Specialized individual support sessions for anxiety attacks, depression, acute psychological stress, and building psychological resilience.',
    },
    category: { ar: 'جلسات فردية', en: 'Individual Sessions' },
    icon: 'heart',
  },
  {
    key: 'educational',
    title: { ar: 'الاستشارات التربوية', en: 'Educational Counseling' },
    description: {
      ar: 'إرشاد متخصص للآباء والأمهات للتعامل العلمي مع تحديات الطفولة، مرحلة المراهقة، والاضطرابات النمائية وإدارة السلوك.',
      en: 'Specialized guidance for parents on scientifically handling childhood challenges, adolescence, developmental disorders, and behavior management.',
    },
    category: { ar: 'أسرة ومراهقة', en: 'Family & Teens' },
    icon: 'users',
  },
  {
    key: 'family',
    title: { ar: 'الاستشارات الزوجية والأسرية', en: 'Marriage & Family Counseling' },
    description: {
      ar: 'إعادة بناء قنوات الحوار الفعال بين الزوجين، حل الخلافات الأسرية العميقة، والتأهيل لما قبل الزواج لضمان بيت مستقر.',
      en: 'Rebuilding effective dialogue between spouses, resolving deep family conflicts, and premarital preparation for a stable home.',
    },
    category: { ar: 'أزواج ومقبلون', en: 'Couples & Engaged' },
    icon: 'handshake',
  },
  {
    key: 'speech',
    title: { ar: 'التخاطب وعيوب النطق والكلام', en: 'Speech & Language Therapy' },
    description: {
      ar: 'تشخيص وعلاج مشكلات التأتأة، التلعثم، اللدغات، تأخر النطق، واضطرابات الصوت للأطفال والكبار بأساليب علاجية حديثة.',
      en: 'Diagnosis and treatment of stuttering, speech impediments, lisps, speech delay, and voice disorders for children and adults with modern therapeutic methods.',
    },
    category: { ar: 'أطفال وبالغين', en: 'Children & Adults' },
    icon: 'speech',
  },
  {
    key: 'behavior',
    title: { ar: 'تعديل وتوجيه السلوك', en: 'Behavior Modification' },
    description: {
      ar: 'برامج علاجية سلوكية محكمة للتعامل مع فرط الحركة وتشتت الانتباه (ADHD)، العناد، والعصبية، والانسحاب الاجتماعي.',
      en: 'Structured behavioral therapy programs for hyperactivity and attention deficit (ADHD), stubbornness, irritability, and social withdrawal.',
    },
    category: { ar: 'تعديل سلوكي', en: 'Behavioral Therapy' },
    icon: 'brain',
  },
  {
    key: 'skills',
    title: { ar: 'تنمية المهارات والقدرات', en: 'Skills & Abilities Development' },
    description: {
      ar: 'خطط فردية لتطوير الذكاءات، مهارات التركيز، وآليات التفكير الإبداعي، وخطط الأداء المعرفي للأطفال والشباب.',
      en: 'Individual plans for developing intelligence, focus skills, creative thinking, and cognitive performance for children and youth.',
    },
    category: { ar: 'قدرات ومهارات', en: 'Abilities & Skills' },
    icon: 'sparkles',
  },
]

export const institutionalSolutions = {
  tag: { ar: 'حلول مخصصة للشركات', en: 'Tailored Corporate Solutions' },
  title: { ar: 'برامج الصحة النفسية للمؤسسات والمدارس والشركات', en: 'Mental Health Programs for Organizations, Schools & Companies' },
  description: {
    ar: 'نوفر استشارات مؤسسية، ورش عمل تطبيقية، وجلسات تفريغ نفسي لموظفي الشركات والكوادر التعليمية، وإدارة قلق الإنتاجية وجودة بيئة العمل.',
    en: 'We provide institutional consulting, hands-on workshops, and stress-relief sessions for company employees and teaching staff, plus productivity-anxiety management and workplace quality improvement.',
  },
  cta: { ar: 'طلب العرض المؤسسي', en: 'Request the Corporate Offer' },
} as const

export const corporateServices: HomeService[] = [
  {
    key: 'edu-institutions',
    title: { ar: 'المؤسسات التعليمية', en: 'Educational Institutions' },
    description: {
      ar: 'برامج متكاملة لدعم المؤسسات التعليمية (الحضانات والمدارس والجامعات) لتعزيز الصحة النفسية للطلاب والكوادر التعليمية وتأهيلها.',
      en: 'Integrated programs supporting educational institutions (nurseries, schools, universities) to strengthen the mental health of students and teaching staff.',
    },
    category: { ar: 'تعليم', en: 'Education' },
    icon: 'graduation',
  },
  {
    key: 'health-institutions',
    title: { ar: 'المؤسسات الصحية', en: 'Health Institutions' },
    description: {
      ar: 'برامج تطويرية للعاملين في القطاع الصحي لتعزيز الصحة النفسية والوقاية من الإرهاق الوظيفي.',
      en: 'Development programs for healthcare workers to promote mental health and prevent professional burnout.',
    },
    category: { ar: 'صحة', en: 'Health' },
    icon: 'heart',
  },
  {
    key: 'companies',
    title: { ar: 'الشركات والمؤسسات', en: 'Companies & Organizations' },
    description: {
      ar: 'حلول متكاملة لتعزيز الصحة النفسية في بيئة العمل وزيادة الإنتاجية والرضا الوظيفي وخدمات الـBusiness Psychology.',
      en: 'Integrated solutions for workplace mental health, higher productivity and job satisfaction, and business psychology services.',
    },
    category: { ar: 'أعمال', en: 'Business' },
    icon: 'users',
  },
]

export const homeBenefits = [
  {
    title: 'نخبة من الاستشاريين والأطباء المعتمدين',
    description: 'خبرات إكلينيكية وعلاجية متخصصة ومسجلة بأرقى الهيئات والبروتوكولات العلاجية العالمية.',
  },
  {
    title: 'مرونة تامة في اختيار مكان وطريقة الجلسة',
    description: 'حضور شخصي في عيادتنا برعاية تامة، أو بجلسات فيديو مشفرة عالية الخصوصية من أي مكان.',
  },
  {
    title: 'سرية تامة ومحيط آمن وخالٍ من الأحكام',
    description: 'نضمن الحفاظ المطلق على سرية بياناتك وتفاصيل جلساتك وفق أشد اللوائح المهنية صرامة.',
  },
] as const

export const featuredTraining = {
  badge: 'برنامج تدريبي تفاعلي متميز',
  dateAr: 'السبت القادم، ٥ أكتوبر ٢٠٢٤',
  title: 'تهيئة الطفل لمرحلة البلوغ والمراهقة الواعية',
  description: 'دورة إرشادية وتدريب عملي يقدمه خبراء الاستشارات الأسرية، لإرشاد الوالدين لطرق التعامل السليم والتوجيه البناء مع التغيرات السلوكية والفسيولوجية للمراهق وبناء حوار أسري بنّاء دون توتر أو صراع.',
  audience: 'الآباء، الأمهات والمعلمون',
  duration: '4 أسابيع مكثفة',
  primaryCta: 'استكشف مسارك التدريبي',
  secondaryCta: 'عرض المحاور أونلاين',
} as const

export const bookingChannels = [
  {
    key: 'online',
    category: { ar: 'عيادتك من أي مكان', en: 'Your clinic from anywhere' },
    title: { ar: 'الجلسات والاستشارات أونلاين', en: 'Online Sessions & Consultations' },
    description: {
      ar: 'استشارات فيديو خاصة ومشفرة عبر منصتنا، تتيح لك التحدث بحرية تامة للمختصين مباشرة من منزلك مع إمكانية جدولة المواعيد بما يتوافق مع جدولك اليومي كامل وبسرية تامة.',
      en: 'Private, encrypted video consultations on our platform let you speak freely with specialists directly from your home, with scheduling that fits your daily routine and full confidentiality.',
    },
    points: [
      { ar: 'خصوصية تامة وإمكانية تعيين اسم مستعار في النظام', en: 'Full privacy, with the option to use a pseudonym in the system' },
      { ar: 'سهولة الدفع الإلكتروني بمختلف الوسائل وسداد آمن', en: 'Easy electronic payment through multiple secure methods' },
      { ar: 'متابعة مستمرة وتعيين مواعيد إضافية عبر المنصة', en: 'Continuous follow-up and extra appointments through the platform' },
    ],
    cta: { ar: 'احجز استشارتك أونلاين الآن', en: 'Book your online consultation now' },
  },
  {
    key: 'in-person',
    category: { ar: 'المقر الرئيسي المباشر', en: 'Our Main Headquarters' },
    title: { ar: 'الجلسات الحضورية بمقر تواصل أكاديمي', en: 'In-Person Sessions at the Academy' },
    description: {
      ar: 'جلسات علاجية وجهاً لوجه في غرف استشارة مصممة خصيصاً لتوفير أقصى درجات الهدوء والراحة النفسية، مع إمكانية استخدام أدوات ومقاييس نفسية وعقلية معتمدة.',
      en: 'Face-to-face therapy sessions in consultation rooms designed for maximum calm and psychological comfort, with access to certified psychological and cognitive assessment tools.',
    },
    points: [
      { ar: 'بيئة عيادية مريحة ومجهزة وفق أعلى المواصفات', en: 'A comfortable clinic environment equipped to the highest standards' },
      { ar: 'تطبيق المعايير بدقة للاختبارات النفسية واللغوية المتخصصة', en: 'Precise administration of specialized psychological and language assessments' },
      { ar: 'مواعيد دقيقة دون فترات انتظار طويلة', en: 'Punctual appointments without long waiting times' },
    ],
    cta: { ar: 'احجز موعدك الحضوري', en: 'Book your in-person appointment' },
  },
] as const

export const homeFaqs = [
  {
    q: {
      ar: 'كيف أختار بين الجلسات الحضورية والجلسات الأونلاين؟',
      en: 'How do I choose between in-person and online sessions?',
    },
    a: {
      ar: 'كلا الخيارين يحققان نفس الفعالية العلاجية، الفارق فقط إذا كانت ظروف العمل والمواعيد تفضل أو تمنع حضورك للمقر، أو تحتاج لتطبيق مقاييس نفسية وأدوات تتطلب تدريبًا واختبارات حضورية، فالخيار الحضوري هو الأنسب. أما إذا كنت تبحث عن توفير وقت التنقل أو تقيم خارج محافظة المقر أو خارج مصر، فالجلسات الأونلاين خيار ممتاز.',
      en: 'Both options achieve the same therapeutic effectiveness. The difference is only whether your work and schedule allow coming to our headquarters, or you need psychological assessments and tools that require in-person administration, in which case in-person is the better fit. If you want to save commute time or live outside the headquarters governorate or outside Egypt, online sessions are an excellent choice.',
    },
  },
  {
    q: {
      ar: 'هل جميع البيانات والجلسات تخضع لسرية تامة؟',
      en: 'Are all data and sessions fully confidential?',
    },
    a: {
      ar: 'نعم وبشكل قاطع، تخضع كافة بيانات العملاء ومحتوى الجلسات لأعلى معايير السرية الطبية والميثاق الأخلاقي المعتمد، ولا يُطلع عليها أي طرف ثالث على الإطلاق.',
      en: 'Yes, absolutely. All client data and session content are subject to the highest medical confidentiality standards and the accredited code of ethics, and no third party is ever given access to them.',
    },
  },
  {
    q: {
      ar: 'ما هي مدة الجلسة الاستشارية وكيف تتم المتابعة؟',
      en: 'How long is a consultation session and how does follow-up work?',
    },
    a: {
      ar: 'تتراوح مدة الجلسة عادة بين 45 إلى 60 دقيقة حسب نوع الاستشارة، ويتم الاتفاق مع المعالج على خطة المتابعة الدورية عبر المنصة.',
      en: 'A session usually lasts between 45 and 60 minutes depending on the consultation type, and a periodic follow-up plan is agreed with your therapist through the platform.',
    },
  },
  {
    q: {
      ar: 'كيف يتم تحديد الأخصائي أو المعالج الأنسب لحالتي؟',
      en: 'How is the most suitable specialist or therapist for my case chosen?',
    },
    a: {
      ar: 'يقوم فريق التقييم الأولي بمراجعة نوع الاستشارة وتوجيهك للاستشاري الأنسب في تخصصه الدقيق لضمان تحقيق أفضل النتائج العلاجية.',
      en: 'Our initial assessment team reviews your consultation type and directs you to the most suitable consultant in their exact specialty to ensure the best therapeutic results.',
    },
  },
  {
    q: {
      ar: 'ما هي سياسة إلغاء المواعيد أو إعادة جدولتها؟',
      en: 'What is the appointment cancellation and rescheduling policy?',
    },
    a: {
      ar: 'يمكنك إعادة جدولة الموعد أو إلغاؤه بسهولة من خلال حسابك على المنصة قبل موعد الجلسة بـ 24 ساعة على الأقل دون أي رسوم إضافية.',
      en: 'You can easily reschedule or cancel your appointment through your account on the platform at least 24 hours before the session, with no extra fees.',
    },
  },
] as const

// The Arabic text stays the canonical value submitted to the booking flow;
// render the localized label with pick().
export const quickConsultServices: LText[] = [
  { ar: 'الاستشارات النفسية', en: 'Psychological Counseling' },
  { ar: 'الاستشارات التربوية', en: 'Educational Counseling' },
  { ar: 'الاستشارات الزوجية والأسرية', en: 'Marriage & Family Counseling' },
  { ar: 'التخاطب وعيوب النطق والكلام', en: 'Speech & Language Therapy' },
  { ar: 'تعديل وتوجيه السلوك', en: 'Behavior Modification' },
  { ar: 'تنمية المهارات والقدرات', en: 'Skills & Abilities Development' },
]
