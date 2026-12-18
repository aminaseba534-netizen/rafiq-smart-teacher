import {
  InteractiveLessonVisualData,
  InteractiveSvgHotspot,
  InteractiveSvgMode,
  LessonVoiceExplanationData,
  OfficialLessonText,
} from '../types';

const VISUAL_CACHE_PREFIX = 'rafiq_lesson_visual_v2_';
const VOICE_CACHE_PREFIX = 'rafiq_lesson_voice_v2_';

export function detectLessonVoiceLanguage(subject: string): 'ar-SA' | 'fr-FR' | 'en-US' {
  const s = (subject || '').trim().toLowerCase();
  if (s.includes('فرنسي') || s.includes('الفرنسية') || s.includes('français') || s.includes('french')) {
    return 'fr-FR';
  }
  if (s.includes('إنجليز') || s.includes('انجليز') || s.includes('الإنجليزية') || s.includes('english')) {
    return 'en-US';
  }
  return 'ar-SA';
}

export function loadCachedLessonVisual(lessonId: string): InteractiveLessonVisualData | null {
  try {
    const raw = window.localStorage.getItem(`${VISUAL_CACHE_PREFIX}${lessonId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InteractiveLessonVisualData;
    if (parsed && parsed.svgDiagram && Array.isArray(parsed.hotspots) && parsed.hotspots.length > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedLessonVisual(lessonId: string, data: InteractiveLessonVisualData): void {
  try {
    window.localStorage.setItem(`${VISUAL_CACHE_PREFIX}${lessonId}`, JSON.stringify(data));
  } catch {
    // ignore storage quota
  }
}

export function loadCachedLessonVoice(lessonId: string): LessonVoiceExplanationData | null {
  try {
    const raw = window.localStorage.getItem(`${VOICE_CACHE_PREFIX}${lessonId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LessonVoiceExplanationData;
    if (parsed && parsed.voiceScript) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function saveCachedLessonVoice(lessonId: string, data: LessonVoiceExplanationData): void {
  try {
    window.localStorage.setItem(`${VOICE_CACHE_PREFIX}${lessonId}`, JSON.stringify(data));
  } catch {
    // ignore storage quota
  }
}

function inferInteractiveMode(lesson: OfficialLessonText): InteractiveSvgMode {
  const hay = `${lesson.subject} ${lesson.title} ${lesson.content}`.toLowerCase();
  if (
    hay.includes('كهرب') ||
    hay.includes('دارة') ||
    hay.includes('مصباح') ||
    hay.includes('قاطعة') ||
    hay.includes('تيار') ||
    hay.includes('فيزياء')
  ) {
    return 'electric_circuit';
  }
  if (
    hay.includes('علوم') ||
    hay.includes('نبات') ||
    hay.includes('تنفس') ||
    hay.includes('هضم') ||
    hay.includes('دوران') ||
    hay.includes('قلب') ||
    hay.includes('زهرة') ||
    hay.includes('جسم') ||
    hay.includes('عضل') ||
    hay.includes('خلية')
  ) {
    return 'anatomy_hotspots';
  }
  if (
    hay.includes('رياضيات') ||
    hay.includes('كسر') ||
    hay.includes('كسور') ||
    hay.includes('هندسة') ||
    hay.includes('مثلث') ||
    hay.includes('محيط') ||
    hay.includes('مساحة') ||
    hay.includes('زاوية') ||
    hay.includes('عدد') ||
    hay.includes('ساعة') ||
    hay.includes('وقت')
  ) {
    return 'math_fraction_geometry';
  }
  if (
    hay.includes('تاريخ') ||
    hay.includes('جغرافيا') ||
    hay.includes('خريطة') ||
    hay.includes('قارة') ||
    hay.includes('مناخ') ||
    hay.includes('جزائر') ||
    hay.includes('حضارة')
  ) {
    return 'geography_map';
  }
  if (
    hay.includes('عربية') ||
    hay.includes('فرنسية') ||
    hay.includes('إنجليزية') ||
    hay.includes('إعراب') ||
    hay.includes('جملة') ||
    hay.includes('فعل') ||
    hay.includes('مبتدأ') ||
    hay.includes('grammar') ||
    hay.includes('verbe')
  ) {
    return 'grammar_structure';
  }
  return 'general_hotspots';
}

export function buildFallbackInteractiveVisual(
  lesson: OfficialLessonText
): InteractiveLessonVisualData {
  const mode = inferInteractiveMode(lesson);
  const hay = `${lesson.title} ${lesson.content}`.toLowerCase();
  const sentences = (lesson.content || '')
    .split(/[.!؟\n]+/)
    .map((s: string) => s.trim())
    .filter((s: string) => s.length >= 8);
  const firstPoint = sentences[0] || `الفكرة الأساسية لدرس ${lesson.title}`;
  const secondPoint = sentences[1] || 'لاحظ الترابط الجميل بين أجزاء المشهد لفهم الفكرة بسرعة.';
  const thirdPoint = sentences[2] || 'طبّق هذه القاعدة في التمارين لتحصد النقاط الكاملة.';

  if (mode === 'electric_circuit') {
    const hotspots: InteractiveSvgHotspot[] = [
      {
        id: 'h1',
        label: '1',
        shortTitle: 'البطارية (المولد)',
        xPercent: 18,
        yPercent: 52,
        explanation:
          'توفّر الطاقة الكهربائية اللازمة لتحريك الشحنات في الدارة الكهربائية من القطب الموجب إلى السالب.',
        example: 'انتبه لرمزي (+) و(-) على عمود التغذية.',
      },
      {
        id: 'h2',
        label: '2',
        shortTitle: 'القاطعة التفاعلية',
        xPercent: 50,
        yPercent: 22,
        explanation:
          'تتحكم في فتح الدارة وغلقها: عند غلقها يمر التيار الكهربائي، وعند فتحها ينقطع فوراً.',
        example: 'اضغط على زر تشغيل القاطعة أعلى اللوحة لمشاهدة توهج المصباح!',
      },
      {
        id: 'h3',
        label: '3',
        shortTitle: 'المصباح الكهربائي',
        xPercent: 82,
        yPercent: 52,
        explanation:
          'يحوّل الطاقة الكهربائية إلى ضوء وحرارة بمجرد إغلاق الدارة وتوصيل جميع الأسلاك بشكل سليم.',
        example: 'يتوهج سلك التنجستين داخل الزجاج عند مرور التيار.',
      },
      {
        id: 'h4',
        label: '4',
        shortTitle: 'أسلاك التوصيل النحاسية',
        xPercent: 50,
        yPercent: 82,
        explanation:
          'مصنوعة من النحاس الناقل للتيار، وتربط المولد بالقاطعة والمصباح في حلقة مغلقة واحدة.',
        example: 'النحاس مادة ناقلة بينما الغلاف البلاستيكي عازل للحماية.',
      },
    ];

    const svgDiagram = `<svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="labBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F8FAFC"/>
          <stop offset="100%" stop-color="#EFF6FF"/>
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="548" height="308" rx="24" fill="url(#labBg)" stroke="#BFDBFE" stroke-width="2"/>
      <rect x="28" y="254" width="504" height="38" rx="12" fill="#E2E8F0"/>
      <g data-hotspot="h4">
        <path d="M96 140 L96 76 L248 76" fill="none" stroke="#EA580C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M312 76 L464 76 L464 134" fill="none" stroke="#EA580C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M96 208 L96 254 L464 254 L464 210" fill="none" stroke="#2563EB" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g data-hotspot="h1">
        <rect x="60" y="130" width="72" height="84" rx="14" fill="#F59E0B" stroke="#92400E" stroke-width="3"/>
        <rect x="60" y="130" width="72" height="24" rx="10" fill="#1E293B"/>
        <rect x="78" y="118" width="12" height="12" rx="3" fill="#DC2626"/>
        <rect x="102" y="118" width="12" height="12" rx="3" fill="#64748B"/>
        <circle cx="84" cy="176" r="10" fill="#FEF3C7"/>
        <path d="M84 171 V181 M79 176 H89" stroke="#B45309" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="108" cy="176" r="10" fill="#E2E8F0"/>
        <path d="M103 176 H113" stroke="#1E293B" stroke-width="2.5" stroke-linecap="round"/>
      </g>
      <g data-hotspot="h2">
        <rect x="234" y="66" width="92" height="24" rx="8" fill="#CBD5E1" stroke="#475569" stroke-width="2"/>
        <circle cx="248" cy="76" r="7" fill="#D97706" stroke="#78350F" stroke-width="2"/>
        <circle cx="312" cy="76" r="7" fill="#D97706" stroke="#78350F" stroke-width="2"/>
        <circle cx="280" cy="48" r="16" fill="#DBEAFE" opacity="0.5"/>
      </g>
      <g data-hotspot="h3">
        <ellipse cx="464" cy="158" rx="34" ry="38" fill="#FEF9C3" stroke="#D97706" stroke-width="3"/>
        <path d="M452 164 C452 142, 476 142, 476 164" fill="none" stroke="#B45309" stroke-width="3" stroke-linecap="round"/>
        <path d="M455 164 L464 150 L473 164" fill="none" stroke="#F59E0B" stroke-width="2.5"/>
        <rect x="448" y="192" width="32" height="20" rx="5" fill="#94A3B8" stroke="#475569" stroke-width="2"/>
        <line x1="450" y1="199" x2="478" y2="199" stroke="#64748B" stroke-width="2"/>
        <line x1="450" y1="206" x2="478" y2="206" stroke="#64748B" stroke-width="2"/>
      </g>
    </svg>`;

    return {
      lessonId: lesson.id,
      title: lesson.title,
      interactionMode: 'electric_circuit',
      caption: `مشهد الدارة الكهربائية التفاعلية: ${lesson.title}`,
      svgDiagram,
      hotspots,
      circuitInfo: {
        switchLabel: 'القاطعة',
        closedStateText: 'الدارة مغلقة — التيار الكهربائي يمر والمصباح متوهج!',
        openStateText: 'الدارة مفتوحة — اضغط على زر القاطعة لغلق الدارة وإشعال المصباح.',
        bulbXPercent: 83,
        bulbYPercent: 51,
        switchXPercent: 50,
        switchYPercent: 22,
      },
      teacherVoiceScript: `أَهْلاً بِكَ يَا بَطَلُ، فِي دَرْسِ ${lesson.title}. هَذَا مَشْهَدُ الدَّارَةِ الكَهْرَبَائِيَّةِ البَسِيطَةِ. اِضْغَطْ عَلَى القَاطِعَةِ، لِتُغْلِقَ الدَّارَةَ وَتُشَاهِدَ تَوَهُّجَ المِصْبَاحِ، وَاخْتَرِ العَنَاصِرَ بِالأَسْفَلِ لِتَكْتَشِفَ دَوْرَ كُلِّ جُزْءٍ.`,
    };
  }

  if (mode === 'anatomy_hotspots') {
    const hotspots: InteractiveSvgHotspot[] = [
      {
        id: 'h1',
        label: '1',
        shortTitle: 'الجذور والتربة',
        xPercent: 50,
        yPercent: 80,
        explanation: firstPoint,
        example: 'تمتص الجذور الماء والأملاح المعدنية وتثبت النبات بقوة في التربة.',
      },
      {
        id: 'h2',
        label: '2',
        shortTitle: 'الساق الناقل',
        xPercent: 50,
        yPercent: 55,
        explanation: secondPoint,
        example: 'ينقل الساق النسغ الناقص إلى الأوراق ويحمل الأوراق نحو ضوء الشمس.',
      },
      {
        id: 'h3',
        label: '3',
        shortTitle: 'الأوراق الخضراء',
        xPercent: 30,
        yPercent: 45,
        explanation: thirdPoint,
        example: 'تتنفس الأوراق وتصنع الغذاء بفضل الضوء واليخضور الأخضر.',
      },
      {
        id: 'h4',
        label: '4',
        shortTitle: 'الزهرة والضوء',
        xPercent: 50,
        yPercent: 22,
        explanation: `في درس «${lesson.title}»، تتكامل أجزاء الكائن الحي بفضل الطاقة والضوء لإتمام النمو والتكاثر.`,
        example: 'اضغط على أي جزء في النبات لتراه يضيء بوضوح!',
      },
    ];

    const svgDiagram = `<svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="skyPlant" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#E0F2FE"/>
          <stop offset="100%" stop-color="#F0FDF4"/>
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="548" height="308" rx="24" fill="url(#skyPlant)" stroke="#A7F3D0" stroke-width="2"/>
      <circle cx="486" cy="54" r="28" fill="#FDE047" stroke="#F59E0B" stroke-width="3"/>
      <path d="M446 54 H432 M486 94 V108 M454 82 L444 92 M518 82 L528 92" stroke="#F59E0B" stroke-width="3" stroke-linecap="round"/>
      <path d="M6 232 Q140 220 280 232 T554 232 L554 314 L6 314 Z" fill="#92400E"/>
      <path d="M6 232 Q140 220 280 232 T554 232" fill="none" stroke="#16A34A" stroke-width="8" stroke-linecap="round"/>
      <g data-hotspot="h1">
        <path d="M280 232 Q276 266 246 286 M280 236 Q282 272 280 298 M280 232 Q292 264 322 288 M262 266 Q242 272 224 268 M296 264 Q316 270 338 262" fill="none" stroke="#FDE68A" stroke-width="5" stroke-linecap="round"/>
        <circle cx="246" cy="286" r="4" fill="#FEF3C7"/>
        <circle cx="322" cy="288" r="4" fill="#FEF3C7"/>
      </g>
      <g data-hotspot="h2">
        <path d="M276 234 Q274 166 280 96 L288 96 Q284 166 286 234 Z" fill="#15803D" stroke="#14532D" stroke-width="2"/>
        <path d="M280 170 Q244 150 220 152" fill="none" stroke="#16A34A" stroke-width="5" stroke-linecap="round"/>
        <path d="M284 142 Q322 124 346 128" fill="none" stroke="#16A34A" stroke-width="5" stroke-linecap="round"/>
      </g>
      <g data-hotspot="h3">
        <path d="M222 152 C175 112 146 138 164 174 C180 196 210 178 222 152 Z" fill="#22C55E" stroke="#15803D" stroke-width="2.5"/>
        <path d="M174 162 L216 154" stroke="#BBF7D0" stroke-width="2" stroke-linecap="round"/>
        <path d="M342 128 C388 88 422 114 402 150 C384 174 354 154 342 128 Z" fill="#22C55E" stroke="#15803D" stroke-width="2.5"/>
        <path d="M392 138 L348 130" stroke="#BBF7D0" stroke-width="2" stroke-linecap="round"/>
      </g>
      <g data-hotspot="h4">
        <circle cx="284" cy="54" r="18" fill="#F43F5E"/>
        <circle cx="308" cy="70" r="18" fill="#FB7185"/>
        <circle cx="298" cy="96" r="18" fill="#F43F5E"/>
        <circle cx="270" cy="96" r="18" fill="#FB7185"/>
        <circle cx="260" cy="70" r="18" fill="#F43F5E"/>
        <circle cx="284" cy="76" r="15" fill="#FACC15" stroke="#CA8A04" stroke-width="2.5"/>
      </g>
    </svg>`;

    return {
      lessonId: lesson.id,
      title: lesson.title,
      interactionMode: 'anatomy_hotspots',
      caption: `رسم توضيحي تفاعلي للعلوم: ${lesson.title}`,
      svgDiagram,
      hotspots,
      teacherVoiceScript: `مَرْحَباً يَا بَطَلَ العِلْمِ. فِي دَرْسِ ${lesson.title} نَسْتَكْشِفُ أَجْزَاءَ الطَّبِيعَةِ وَوَظِيفَةَ كُلِّ عُنْصُرٍ. اِضْغَطْ عَلَى الأَزْرَارِ أَسْفَلَ الرَّسْمِ لِتَرَى كُلَّ جُزْءٍ يَتَوَهَّجُ.`,
    };
  }

  if (mode === 'math_fraction_geometry') {
    const isClockLesson =
      hay.includes('ساعة') || hay.includes('الوقت') || hay.includes('دقيق') || hay.includes('توقيت');

    if (isClockLesson) {
      const hotspots: InteractiveSvgHotspot[] = [
        {
          id: 'h1',
          label: '1',
          shortTitle: 'عقرب الساعات (القصير)',
          xPercent: 45,
          yPercent: 42,
          explanation: firstPoint,
          example: 'العقرب القصير يشير دائماً إلى رقم الساعة الحالية.',
        },
        {
          id: 'h2',
          label: '2',
          shortTitle: 'عقرب الدقائق (الطويل)',
          xPercent: 60,
          yPercent: 32,
          explanation: secondPoint,
          example: 'كل قفزة بين رقمين متتاليين تساوي 5 دقائق كاملة.',
        },
        {
          id: 'h3',
          label: '3',
          shortTitle: 'أرقام الميناء (1 إلى 12)',
          xPercent: 50,
          yPercent: 20,
          explanation: thirdPoint,
          example: 'نصف الساعة يعني أن العقرب الطويل عند الرقم 6 (30 دقيقة).',
        },
        {
          id: 'h4',
          label: '4',
          shortTitle: 'إطار الساعة والضبط',
          xPercent: 50,
          yPercent: 80,
          explanation: `يساعدك ضبط الوقت في درس «${lesson.title}» على تنظيم يومك وحل مسائل المدد بدقة.`,
          example: 'الساعة الواحدة = 60 دقيقة.',
        },
      ];

      const svgDiagram = `<svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg">
        <rect x="6" y="6" width="548" height="308" rx="24" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="2"/>
        <g data-hotspot="h4">
          <circle cx="280" cy="160" r="126" fill="#1D4ED8" stroke="#1E3A8A" stroke-width="4"/>
          <circle cx="280" cy="160" r="110" fill="#FFFFFF" stroke="#93C5FD" stroke-width="3"/>
        </g>
        <g data-hotspot="h3">
          <text x="280" y="78" text-anchor="middle" font-size="22" font-weight="bold" fill="#1E3A8A">12</text>
          <text x="366" y="168" text-anchor="middle" font-size="22" font-weight="bold" fill="#1E3A8A">3</text>
          <text x="280" y="254" text-anchor="middle" font-size="22" font-weight="bold" fill="#1E3A8A">6</text>
          <text x="194" y="168" text-anchor="middle" font-size="22" font-weight="bold" fill="#1E3A8A">9</text>
          <circle cx="328" cy="84" r="4" fill="#64748B"/>
          <circle cx="360" cy="116" r="4" fill="#64748B"/>
          <circle cx="360" cy="204" r="4" fill="#64748B"/>
          <circle cx="328" cy="236" r="4" fill="#64748B"/>
          <circle cx="232" cy="236" r="4" fill="#64748B"/>
          <circle cx="200" cy="204" r="4" fill="#64748B"/>
          <circle cx="200" cy="116" r="4" fill="#64748B"/>
          <circle cx="232" cy="84" r="4" fill="#64748B"/>
        </g>
        <g data-hotspot="h1">
          <line x1="280" y1="160" x2="226" y2="126" stroke="#DC2626" stroke-width="8" stroke-linecap="round"/>
        </g>
        <g data-hotspot="h2">
          <line x1="280" y1="160" x2="342" y2="104" stroke="#059669" stroke-width="5" stroke-linecap="round"/>
        </g>
        <circle cx="280" cy="160" r="9" fill="#F59E0B" stroke="#78350F" stroke-width="2"/>
      </svg>`;

      return {
        lessonId: lesson.id,
        title: lesson.title,
        interactionMode: 'math_fraction_geometry',
        caption: `ساعة تفاعلية لتعلّم الوقت: ${lesson.title}`,
        svgDiagram,
        hotspots,
        teacherVoiceScript: `أَهْلاً بِبَطَلِ الرِّيَاضِيَّاتِ. اُنْظُرْ إِلَى هَذِهِ السَّاعَةِ الجَمِيلَةِ، وَاِضْغَطْ عَلَى كُلِّ زِرٍّ بِالأَسْفَلِ لِتَعْرِفَ دَوْرَ العَقْرَبِ القَصِيرِ وَالطَّوِيلِ.`,
      };
    }

    const hotspots: InteractiveSvgHotspot[] = [
      {
        id: 'h1',
        label: '1',
        shortTitle: 'دائرة الكسور الملونة',
        xPercent: 28,
        yPercent: 52,
        explanation: firstPoint,
        example: 'الأجزاء الملوّنة تمثل البسط، ومجموع الأجزاء المتساوية يمثل المقام.',
      },
      {
        id: 'h2',
        label: '2',
        shortTitle: 'المثلث والزاوية القائمة',
        xPercent: 62,
        yPercent: 46,
        explanation: secondPoint,
        example: 'يساعدنا رسم الشكل الهندسي على حساب المحيط والمساحة بدون خطأ.',
      },
      {
        id: 'h3',
        label: '3',
        shortTitle: 'المسطرة والقياس',
        xPercent: 50,
        yPercent: 80,
        explanation: thirdPoint,
        example: 'استعمل وحدة القياس الصحيحة (سم أو م) عند كتابة النتيجة.',
      },
      {
        id: 'h4',
        label: '4',
        shortTitle: 'مكعب الأعداد والوحدات',
        xPercent: 82,
        yPercent: 46,
        explanation: `في درس «${lesson.title}»، يسهّل التمثيل الهندسي فهم العمليات والأعداد بسرعة.`,
        example: 'تحقق دائماً من الناتج بمقارنته بالرسم!',
      },
    ];

    const svgDiagram = `<svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg">
      <rect x="6" y="6" width="548" height="308" rx="24" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="2"/>
      <g data-hotspot="h1">
        <circle cx="136" cy="144" r="78" fill="#FFFFFF" stroke="#1D4ED8" stroke-width="3.5"/>
        <path d="M136 144 L136 66 A78 78 0 0 1 214 144 Z" fill="#3B82F6" stroke="#1D4ED8" stroke-width="2"/>
        <path d="M136 144 L214 144 A78 78 0 0 1 136 222 Z" fill="#F59E0B" stroke="#1D4ED8" stroke-width="2"/>
        <path d="M136 144 L136 222 A78 78 0 0 1 58 144 Z" fill="#10B981" stroke="#1D4ED8" stroke-width="2"/>
        <line x1="136" y1="66" x2="136" y2="222" stroke="#1E3A8A" stroke-width="2.5"/>
        <line x1="58" y1="144" x2="214" y2="144" stroke="#1E3A8A" stroke-width="2.5"/>
      </g>
      <g data-hotspot="h2">
        <polygon points="264,218 264,74 396,218" fill="#DDD6FE" stroke="#7C3AED" stroke-width="4" stroke-linejoin="round"/>
        <rect x="264" y="196" width="22" height="22" fill="#FEF3C7" stroke="#D97706" stroke-width="2.5"/>
        <path d="M364 218 A34 34 0 0 1 372 192" fill="none" stroke="#EC4899" stroke-width="3.5"/>
      </g>
      <g data-hotspot="h4">
        <polygon points="434,114 484,88 524,114 474,140" fill="#FDE68A" stroke="#D97706" stroke-width="2.5"/>
        <polygon points="434,114 474,140 474,200 434,174" fill="#F59E0B" stroke="#B45309" stroke-width="2.5"/>
        <polygon points="474,140 524,114 524,174 474,200" fill="#D97706" stroke="#92400E" stroke-width="2.5"/>
      </g>
      <g data-hotspot="h3">
        <rect x="78" y="252" width="404" height="36" rx="8" fill="#FEF08A" stroke="#CA8A04" stroke-width="2.5"/>
        <line x1="118" y1="252" x2="118" y2="266" stroke="#854D0E" stroke-width="2.5"/>
        <line x1="168" y1="252" x2="168" y2="272" stroke="#854D0E" stroke-width="2.5"/>
        <line x1="218" y1="252" x2="218" y2="266" stroke="#854D0E" stroke-width="2.5"/>
        <line x1="268" y1="252" x2="268" y2="272" stroke="#854D0E" stroke-width="2.5"/>
        <line x1="318" y1="252" x2="318" y2="266" stroke="#854D0E" stroke-width="2.5"/>
        <line x1="368" y1="252" x2="368" y2="272" stroke="#854D0E" stroke-width="2.5"/>
        <line x1="418" y1="252" x2="418" y2="266" stroke="#854D0E" stroke-width="2.5"/>
      </g>
    </svg>`;

    return {
      lessonId: lesson.id,
      title: lesson.title,
      interactionMode: 'math_fraction_geometry',
      caption: `مختبر الأشكال والكسور التفاعلي: ${lesson.title}`,
      svgDiagram,
      hotspots,
      teacherVoiceScript: `أَهْلاً بِبَطَلِ الرِّيَاضِيَّاتِ. تَأَمَّلْ دَائِرَةَ الكُسُورِ وَالمُثَلَّثَ وَالمِسْطَرَةَ فِي الرَّسْمِ، وَاِضْغَطْ عَلَى كُلِّ عُنْصُرٍ بِالأَسْفَلِ لِتَكْتَشِفَ القَاعِدَةَ بِوُضُوحٍ.`,
    };
  }

  if (mode === 'geography_map') {
    const hotspots: InteractiveSvgHotspot[] = [
      {
        id: 'h1',
        label: '1',
        shortTitle: 'الساحل والبحر',
        xPercent: 50,
        yPercent: 26,
        explanation: firstPoint,
        example: 'تمتد السواحل شمالاً بمناخ معتدل وموانئ نشيطة.',
      },
      {
        id: 'h2',
        label: '2',
        shortTitle: 'السلاسل الجبلية',
        xPercent: 35,
        yPercent: 48,
        explanation: secondPoint,
        example: 'الجبال والهضاب تؤثر في توزيع الأمطار والغطاء النباتي.',
      },
      {
        id: 'h3',
        label: '3',
        shortTitle: 'الصحراء والواحات',
        xPercent: 55,
        yPercent: 72,
        explanation: thirdPoint,
        example: 'الواحات الخضراء تحتضن النخيل والمياه الجوفية العذبة.',
      },
      {
        id: 'h4',
        label: '4',
        shortTitle: 'البوصلة والاتجاهات',
        xPercent: 84,
        yPercent: 28,
        explanation: `في درس «${lesson.title}»، تساعدنا البوصلة على تحديد المواقع الجغرافية بدقة.`,
        example: 'الأعلى دائماً نحو الشمال، والأسفل نحو الجنوب.',
      },
    ];

    const svgDiagram = `<svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg">
      <rect x="6" y="6" width="548" height="308" rx="24" fill="#E0F2FE" stroke="#7DD3FC" stroke-width="2"/>
      <g data-hotspot="h1">
        <path d="M6 88 Q90 66 180 88 T360 88 T554 88 L554 148 L6 148 Z" fill="#0284C7"/>
        <path d="M40 110 Q72 98 104 110 M210 116 Q246 104 282 116 M390 108 Q422 96 454 108" fill="none" stroke="#BAE6FD" stroke-width="4" stroke-linecap="round"/>
      </g>
      <g data-hotspot="h2">
        <polygon points="16,210 116,118 214,210" fill="#15803D" stroke="#14532D" stroke-width="2.5"/>
        <polygon points="134,210 248,104 358,210" fill="#16A34A" stroke="#14532D" stroke-width="2.5"/>
        <polygon points="228,122 248,104 268,122 254,126 248,118 242,126" fill="#FFFFFF"/>
      </g>
      <g data-hotspot="h3">
        <path d="M6 210 Q140 184 290 212 T554 202 L554 314 L6 314 Z" fill="#F59E0B"/>
        <path d="M6 254 Q180 232 340 260 T554 248 L554 314 L6 314 Z" fill="#D97706" opacity="0.65"/>
        <ellipse cx="408" cy="264" rx="52" ry="18" fill="#0EA5E9" stroke="#0369A1" stroke-width="2"/>
        <path d="M372 252 Q366 210 382 186" fill="none" stroke="#78350F" stroke-width="6" stroke-linecap="round"/>
        <path d="M382 186 Q356 174 344 192 M382 186 Q388 164 412 178 M382 186 Q408 188 416 206" fill="none" stroke="#15803D" stroke-width="5" stroke-linecap="round"/>
      </g>
      <g data-hotspot="h4">
        <circle cx="484" cy="64" r="38" fill="#FFFFFF" stroke="#1E3A8A" stroke-width="3"/>
        <polygon points="484,32 492,64 484,58 476,64" fill="#DC2626"/>
        <polygon points="484,96 492,64 484,70 476,64" fill="#1E3A8A"/>
        <polygon points="452,64 484,56 478,64 484,72" fill="#64748B"/>
        <polygon points="516,64 484,56 490,64 484,72" fill="#64748B"/>
        <circle cx="484" cy="64" r="5" fill="#F59E0B"/>
      </g>
    </svg>`;

    return {
      lessonId: lesson.id,
      title: lesson.title,
      interactionMode: 'geography_map',
      caption: `مشهد الجغرافيا والتاريخ التفاعلي: ${lesson.title}`,
      svgDiagram,
      hotspots,
      teacherVoiceScript: `مَرْحَباً بِكَ فِي رِحْلَةِ الاِسْتِكْشَافِ لِدَرْسِ ${lesson.title}. اِضْغَطْ عَلَى البَحْرِ أَوْ الجِبَالِ أَوْ الصَّحْرَاءِ أَوِ البُوصَلَةِ بِالأَسْفَلِ لِتَتَعَرَّفَ عَلَى التَّفَاصِيلِ.`,
    };
  }

  // Real illustrated open storybook & desk scene (NO rectangular flowcharts!)
  const hotspots: InteractiveSvgHotspot[] = [
    {
      id: 'h1',
      label: '1',
      shortTitle: 'الكتاب المفتوح (الفكرة)',
      xPercent: 45,
      yPercent: 60,
      explanation: firstPoint,
      example: 'اقرأ السطر الأول في القصة أو النص بتركيز لفهم المعنى العام.',
    },
    {
      id: 'h2',
      label: '2',
      shortTitle: 'القلم الذهبي (التعبير)',
      xPercent: 72,
      yPercent: 58,
      explanation: secondPoint,
      example: 'جرّب صياغة جملة مفيدة جديدة باستعمال الكلمات المفتاحية.',
    },
    {
      id: 'h3',
      label: '3',
      shortTitle: 'مصباح المعرفة (القاعدة)',
      xPercent: 25,
      yPercent: 34,
      explanation: thirdPoint,
      example: 'تذكّر القاعدة الذهبية قبل الإجابة عن أسئلة المرحلة الأخيرة.',
    },
    {
      id: 'h4',
      label: '4',
      shortTitle: 'نجمة التفوق (الخلاصة)',
      xPercent: 76,
      yPercent: 28,
      explanation: `الخلاصة في درس «${lesson.title}» تساعدك على التميز في اللغات والمطالعة والاختبارات.`,
      example: 'انقر على بطاقات المفاجآت بالأسفل لتجمع النقاط!',
    },
  ];

  const svgDiagram = `<svg viewBox="0 0 560 320" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="deskBg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FFFBEB"/>
        <stop offset="100%" stop-color="#FEF3C7"/>
      </linearGradient>
    </defs>
    <rect x="6" y="6" width="548" height="308" rx="24" fill="url(#deskBg)" stroke="#FCD34D" stroke-width="2"/>
    <rect x="16" y="236" width="528" height="66" rx="14" fill="#D97706" opacity="0.22"/>
    <g data-hotspot="h3">
      <circle cx="118" cy="108" r="44" fill="#FEF08A" opacity="0.65"/>
      <ellipse cx="118" cy="106" rx="26" ry="30" fill="#FDE047" stroke="#D97706" stroke-width="3"/>
      <path d="M108 112 Q118 92 128 112" fill="none" stroke="#B45309" stroke-width="3" stroke-linecap="round"/>
      <rect x="106" y="134" width="24" height="16" rx="4" fill="#64748B"/>
      <path d="M72 72 L60 62 M164 72 L176 62 M118 56 V42" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"/>
    </g>
    <g data-hotspot="h1">
      <path d="M150 242 C150 184 226 164 280 184 L280 264 C226 244 150 262 150 242 Z" fill="#FFFFFF" stroke="#1D4ED8" stroke-width="3.5"/>
      <path d="M410 242 C410 184 334 164 280 184 L280 264 C334 244 410 262 410 242 Z" fill="#F8FAFC" stroke="#1D4ED8" stroke-width="3.5"/>
      <line x1="176" y1="202" x2="256" y2="206" stroke="#93C5FD" stroke-width="4" stroke-linecap="round"/>
      <line x1="176" y1="222" x2="252" y2="226" stroke="#BFDBFE" stroke-width="4" stroke-linecap="round"/>
      <line x1="304" y1="206" x2="384" y2="202" stroke="#93C5FD" stroke-width="4" stroke-linecap="round"/>
      <line x1="308" y1="226" x2="384" y2="222" stroke="#BFDBFE" stroke-width="4" stroke-linecap="round"/>
    </g>
    <g data-hotspot="h2">
      <rect x="444" y="138" width="22" height="104" rx="8" transform="rotate(24 455 190)" fill="#2563EB" stroke="#1E3A8A" stroke-width="2.5"/>
      <polygon points="424,234 442,242 418,262" fill="#FDE68A" stroke="#B45309" stroke-width="2"/>
      <circle cx="468" cy="144" r="10" fill="#F59E0B"/>
    </g>
    <g data-hotspot="h4">
      <polygon points="442,48 454,74 482,78 462,98 466,126 442,112 418,126 422,98 402,78 430,74" fill="#F59E0B" stroke="#B45309" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="372" cy="70" r="7" fill="#EC4899"/>
      <circle cx="502" cy="96" r="6" fill="#10B981"/>
    </g>
  </svg>`;

  return {
    lessonId: lesson.id,
    title: lesson.title,
    interactionMode: mode,
    caption: `مشهد توضيحي تفاعلي: ${lesson.title}`,
    svgDiagram,
    hotspots,
    teacherVoiceScript: `مَرْحَباً بِكَ فِي دَرْسِ ${lesson.title}. تَأَمَّلِ الكِتَابَ المَفْتُوحَ وَمِصْبَاحَ المَعْرِفَةِ فِي الرَّسْمِ، وَاِضْغَطْ عَلَى الأَزْرَارِ بِالأَسْفَلِ لِتَسْتَكْشِفَ كُلَّ فِكْرَةٍ.`,
  };
}

export function buildFallbackVoiceExplanation(
  lesson: OfficialLessonText
): LessonVoiceExplanationData {
  const language = detectLessonVoiceLanguage(lesson.subject);
  const cleanBody = (lesson.content || '')
    .replace(/[*#_`~^|>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (language === 'fr-FR') {
    return {
      lessonId: lesson.id,
      title: lesson.title,
      language: 'fr-FR',
      voiceScript: `Bonjour cher élève. Aujourd'hui, nous allons découvrir ensemble la leçon : ${lesson.title}. Voici l'essentiel à retenir : ${cleanBody.slice(0, 420)}. Relis tranquillement les mots clés, puis passe au défi pour gagner des étoiles.`,
      keyTakeaway: lesson.title,
    };
  }
  if (language === 'en-US') {
    return {
      lessonId: lesson.id,
      title: lesson.title,
      language: 'en-US',
      voiceScript: `Hello champion. Today, we are learning about ${lesson.title}. Let us focus on the main idea : ${cleanBody.slice(0, 420)}. Take a moment to review the interactive diagram, and start your challenge.`,
      keyTakeaway: lesson.title,
    };
  }
  return {
    lessonId: lesson.id,
    title: lesson.title,
    language: 'ar-SA',
    voiceScript: `أَهْلاً بِكَ يَا بَطَلُ، فِي دَرْسِ ${lesson.title}، لِمَادَّةِ ${lesson.subject}. دَعْنَا نَفْهَمِ الفِكْرَةَ الأَسَاسِيَّةَ بِبَسَاطَةٍ وَوُضُوحٍ. ${cleanBody.slice(0, 480)}. تَأَمَّلِ الرَّسْمَ التَّفَاعُلِيَّ بِالأَسْفَلِ، وَاِضْغَطْ عَلَى أَجْزَائِهِ، ثُمَّ انْطَلِقْ نَحْوَ الأَلْعَابِ الثَّلَاثِ لِتَحْصُدَ النُّجُومَ الذَّهَبِيَّةَ.`,
    keyTakeaway: cleanBody.split(/[.!؟\n]/)[0]?.trim() || lesson.title,
  };
}
