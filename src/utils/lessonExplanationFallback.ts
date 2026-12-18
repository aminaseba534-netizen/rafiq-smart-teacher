import {
  LessonExplanationSectionData,
  LessonWorkedExample,
  OfficialLessonText,
} from '../types';

const EXPLANATION_CACHE_PREFIX = 'rafiq_lesson_explanation_v1_';

export function loadCachedLessonExplanation(
  lessonId: string
): LessonExplanationSectionData | null {
  try {
    const raw = window.localStorage.getItem(`${EXPLANATION_CACHE_PREFIX}${lessonId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LessonExplanationSectionData;
    if (
      parsed &&
      parsed.goldenRule &&
      Array.isArray(parsed.examples) &&
      parsed.examples.length >= 3
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedLessonExplanation(
  lessonId: string,
  data: LessonExplanationSectionData
): void {
  try {
    window.localStorage.setItem(
      `${EXPLANATION_CACHE_PREFIX}${lessonId}`,
      JSON.stringify(data)
    );
  } catch {
    // Ignore storage quota
  }
}

function isScientificSubject(subject: string, title = ''): boolean {
  const hay = `${subject} ${title}`.toLowerCase();
  return (
    hay.includes('رياضيات') ||
    hay.includes('علمي') ||
    hay.includes('علوم') ||
    hay.includes('فيزياء') ||
    hay.includes('طبيعة') ||
    hay.includes('تكنولوج') ||
    hay.includes('math') ||
    hay.includes('science')
  );
}

function isMathSubject(subject: string, title = ''): boolean {
  const hay = `${subject} ${title}`.toLowerCase();
  return (
    hay.includes('رياضيات') ||
    hay.includes('كسر') ||
    hay.includes('كسور') ||
    hay.includes('هندسة') ||
    hay.includes('مثلث') ||
    hay.includes('محيط') ||
    hay.includes('مساحة') ||
    hay.includes('زاوية') ||
    hay.includes('ساعة') ||
    hay.includes('أعداد')
  );
}

function generateMathSvg(type: 'fraction' | 'clock' | 'geometry'): string {
  if (type === 'clock') {
    return `<svg viewBox="0 0 240 160" xmlns="http://www.w3.org/2000/svg">
      <rect width="240" height="160" rx="14" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="1.5"/>
      <circle cx="120" cy="80" r="54" fill="#FFFFFF" stroke="#1D4ED8" stroke-width="2.5"/>
      <circle cx="120" cy="80" r="4" fill="#F59E0B"/>
      <line x1="120" y1="80" x2="94" y2="60" stroke="#DC2626" stroke-width="4" stroke-linecap="round"/>
      <line x1="120" y1="80" x2="148" y2="52" stroke="#059669" stroke-width="3" stroke-linecap="round"/>
      <text x="120" y="40" text-anchor="middle" font-size="11" font-weight="bold" fill="#1E3A8A">12</text>
      <text x="162" y="84" text-anchor="middle" font-size="11" font-weight="bold" fill="#1E3A8A">3</text>
      <text x="120" y="126" text-anchor="middle" font-size="11" font-weight="bold" fill="#1E3A8A">6</text>
      <text x="78" y="84" text-anchor="middle" font-size="11" font-weight="bold" fill="#1E3A8A">9</text>
    </svg>`;
  }
  if (type === 'geometry') {
    return `<svg viewBox="0 0 240 160" xmlns="http://www.w3.org/2000/svg">
      <rect width="240" height="160" rx="14" fill="#F5F3FF" stroke="#DDD6FE" stroke-width="1.5"/>
      <polygon points="40,126 120,38 200,126" fill="#EDE9FE" stroke="#7C3AED" stroke-width="2.5"/>
      <line x1="120" y1="38" x2="120" y2="126" stroke="#EC4899" stroke-width="2" stroke-dasharray="4 3"/>
      <rect x="120" y="112" width="14" height="14" fill="#FEF3C7" stroke="#D97706" stroke-width="1.5"/>
      <text x="120" y="146" text-anchor="middle" font-size="11" font-weight="bold" fill="#5B21B6">القاعدة = 8 سم</text>
      <text x="136" y="84" font-size="10" font-weight="bold" fill="#BE185D">الارتفاع</text>
    </svg>`;
  }
  return `<svg viewBox="0 0 240 160" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="160" rx="14" fill="#F0FDF4" stroke="#BBF7D0" stroke-width="1.5"/>
    <circle cx="120" cy="80" r="50" fill="#FFFFFF" stroke="#059669" stroke-width="2"/>
    <path d="M120 80 L120 30 A50 50 0 0 1 170 80 Z" fill="#3B82F6" stroke="#1D4ED8" stroke-width="1.5"/>
    <path d="M120 80 L170 80 A50 50 0 0 1 120 130 Z" fill="#10B981" stroke="#059669" stroke-width="1.5"/>
    <line x1="120" y1="30" x2="120" y2="130" stroke="#14532D" stroke-width="1.5"/>
    <line x1="70" y1="80" x2="170" y2="80" stroke="#14532D" stroke-width="1.5"/>
    <text x="120" y="148" text-anchor="middle" font-size="11" font-weight="bold" fill="#065F46">تمثيل الكسر: 2 / 4</text>
  </svg>`;
}

function generateScienceSvg(type: 'circuit' | 'plant' | 'matter'): string {
  if (type === 'circuit') {
    return `<svg viewBox="0 0 240 160" xmlns="http://www.w3.org/2000/svg">
      <rect width="240" height="160" rx="14" fill="#FFFDF7" stroke="#FDE68A" stroke-width="1.5"/>
      <rect x="36" y="32" width="168" height="96" rx="12" fill="none" stroke="#2563EB" stroke-width="3"/>
      <rect x="22" y="64" width="28" height="32" rx="6" fill="#F59E0B" stroke="#B45309" stroke-width="1.5"/>
      <text x="36" y="84" text-anchor="middle" font-size="10" font-weight="bold" fill="#FFFFFF">+/-</text>
      <circle cx="196" cy="80" r="18" fill="#FEF08A" stroke="#CA8A04" stroke-width="2"/>
      <line x1="90" y1="32" x2="140" y2="32" stroke="#059669" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="90" cy="32" r="3" fill="#D97706"/>
      <circle cx="140" cy="32" r="3" fill="#D97706"/>
      <text x="120" y="148" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#1E3A8A">دارة بسيطة مغلقة (المصباح متوهج)</text>
    </svg>`;
  }
  return `<svg viewBox="0 0 240 160" xmlns="http://www.w3.org/2000/svg">
    <rect width="240" height="160" rx="14" fill="#F0FDF4" stroke="#A7F3D0" stroke-width="1.5"/>
    <rect x="0" y="118" width="240" height="42" fill="#78350F" opacity="0.85"/>
    <path d="M120 118 Q118 78 120 46" fill="none" stroke="#15803D" stroke-width="4" stroke-linecap="round"/>
    <path d="M120 74 Q96 60 84 64 C90 84 108 78 120 74 Z" fill="#22C55E"/>
    <path d="M120 62 Q144 48 156 52 C150 72 132 66 120 62 Z" fill="#22C55E"/>
    <circle cx="120" cy="38" r="10" fill="#F43F5E"/>
    <circle cx="120" cy="38" r="5" fill="#FACC15"/>
    <path d="M120 120 Q106 138 92 148 M120 120 Q122 142 120 152 M120 120 Q134 138 148 148" fill="none" stroke="#FDE68A" stroke-width="2.5" stroke-linecap="round"/>
    <text x="120" y="20" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#065F46">أعضاء النبات (جذور - ساق - أوراق)</text>
  </svg>`;
}

export function buildFallbackLessonExplanation(
  lesson: OfficialLessonText
): LessonExplanationSectionData {
  const isMath = isMathSubject(lesson.subject, lesson.title);
  const isSci = isScientificSubject(lesson.subject, lesson.title);
  const cleanTitle = lesson.title.trim();
  const cleanSubject = lesson.subject.trim();

  // 1. Golden Rule (Fully Diacritized, 2-3 lines)
  let goldenRule = '';
  if (isMath) {
    goldenRule = `القَاعِدَةُ الذَّهَبِيَّةُ فِي دَرْسِ «${cleanTitle}»: 
لِحَلِّ أَيِّ مَسْأَلَةٍ أَوْ عَمَلِيَّةٍ بِدِقَّةٍ، نَقْرَأُ الْمُعْطَيَاتِ بِتَمَعُّنٍ، وَنُمَثِّلُ الْمَطْلُوبَ بِرَسْمٍ بَصَرِيٍّ بَسِيطٍ، ثُمَّ نُطَبِّقُ الْقَانُونَ الصَّحِيحَ مَعَ كِتَابَةِ وَحْدَةِ الْقِيَاسِ دُونَ نِسْيَانٍ.`;
  } else if (isSci) {
    goldenRule = `القَاعِدَةُ الذَّهَبِيَّةُ فِي دَرْسِ «${cleanTitle}»: 
تَتَرَابَطُ عَنَاصِرُ الظَّاهِرَةِ الْعِلْمِيَّةِ فِي حَلَقَةٍ مُتَكَامِلَةٍ؛ فَلِكُلِّ عُنْصُرٍ وَظِيفَةٌ مُحَدَّدَةٌ تُحَقِّقُ التَّوَازُنَ، وَبِمُجَرَّدِ تَغَيُّرِ عُنْصُرٍ وَاحِدٍ تَتَغَيَّرُ النَّتِيجَةُ تَبَعاً لَهُ.`;
  } else {
    goldenRule = `القَاعِدَةُ الذَّهَبِيَّةُ فِي دَرْسِ «${cleanTitle}»: 
الْفَهْمُ الصَّحِيحُ يَبْدَأُ بِتَحْدِيدِ الْكَلِمَاتِ الْمِفْتَاحِيَّةِ وَالْفِكْرَةِ الْمِحْوَرِيَّةِ؛ ثُمَّ تَمْيِيزِ الْقَاعِدَةِ وَتَطْبِيقِهَا فِي جُمَلٍ مُفِيدَةٍ وَوَاضِحَةٍ خَالِيَةٍ مِنَ الأَخْطَاءِ.`;
  }

  // 2. Three Step-by-Step Worked Examples
  const examples: LessonWorkedExample[] = [];

  if (isMath) {
    examples.push({
      id: `${lesson.id}_ex_1`,
      title: 'المثال الأول: الفكرة المحورية والتطبيق المباشر',
      badge: 'تطبيق مباشر',
      question: `احْسُبْ أَوْ مَثِّلِ الْقِيمَةَ الْمَطْلُوبَةَ فِي دَرْسِ «${cleanTitle}» حَسَبَ الْمُعْطَيَاتِ الْمُقَدَّمَةِ.`,
      thoughtProcess: `أَوَّلاً: أُحَدِّدُ الْمُعْطَيَاتِ مِنَ السُّؤَالِ.
ثَانِياً: أَتَذَكَّرُ الْقَاعِدَةَ الْحِسَابِيَّةَ الْمُنَاسِبَةَ.
ثَالِثاً: أَقُومُ بِالْحِسَابِ خُطْوَةً بِخُطْوَةٍ دُونَ تَرَدُّدٍ.`,
      finalAnswer: `النَّتِيجَةُ النِّهَائِيَّةُ: نَصِلُ إِلَى الْحَلِّ النَّمُوذَجِيِّ الصَّحِيحِ، وَنَتَحَقَّقُ مِنْ مَنْطِقِيَّةِ الْعَدَدِ وَمُطَابَقَتِهِ لِلشَّكْلِ الْهَنْدَسِيِّ.`,
      svgIllustration: generateMathSvg('fraction'),
    });

    examples.push({
      id: `${lesson.id}_ex_2`,
      title: 'المثال الثاني: وضعية إدماجية من واقع التلميذ',
      badge: 'وضعية واقعية',
      question: `اشْتَرَى أَحْمَدُ مُسْتَلْزَمَاتٍ مَدْرَسِيَّةً تَتَعَلَّقُ بِـ «${cleanTitle}»؛ كَيْفَ نُسَاعِدُهُ فِي حِسَابِ النَّاتِجِ بِطَرِيقَةٍ ذَكِيَّةٍ؟`,
      thoughtProcess: `أَسْتَخْرِجُ الْكَلِمَاتِ الدَّالَّةَ عَلَى الْعَمَلِيَّةِ (جَمْعٌ، طَرْحٌ، أَوْ ضَرْبٌ).
أُرَتِّبُ الْخُطُوَاتِ: كِتَابَةُ الْعَمَلِيَّةِ أُفُقِيّاً ثُمَّ عَمُودِيّاً.
أَتَأَكَّدُ مِنْ وَضْعِ الْفَاصِلَةِ أَوْ الْوَحْدَةِ فِي مَكَانِهَا الصَّحِيحِ.`,
      finalAnswer: `الْحَلُّ الْمُنَظَّمُ: نَكْتُبُ الْجُمْلَةَ الْجَوَابِيَّةَ كَامِلَةً: الْقِيمَةُ الإِجْمَالِيَّةُ = النَّاتِجُ مَعَ وَحْدَةِ الْقِيَاسِ (دج / سم).`,
      svgIllustration: generateMathSvg('geometry'),
    });

    examples.push({
      id: `${lesson.id}_ex_3`,
      title: 'المثال الثالث: تفادي الفخاخ الشائعة والتحقق الذكي',
      badge: 'تحدي الذكاء',
      question: `مَا هُوَ الْخَطَأُ الشَّائِعُ الَّذِي يَقَعُ فِيهِ بَعْضُ التَّلَامِيذِ فِي «${cleanTitle}»، وَكَيْفَ نَتَجَنَّبُهُ؟`,
      thoughtProcess: `أُقَارِنُ بَيْنَ الْإِجَابَةِ الْمُتَسَرِّعَةِ وَالْإِجَابَةِ الْمَدْرُوسَةِ.
أَسْتَعْمِلُ حِيلَةَ التَّحَقُّقِ بِالْعَمَلِيَّةِ الْعَكْسِيَّةِ أَوْ بِالرَّسْمِ التَّوْضِيحِيِّ.`,
      finalAnswer: `التَّحْذِيرُ الْبِيدَاغُوجِيُّ: تَجَنَّبِ التَّسَرُّعَ فِي كِتَابَةِ النَّاتِجِ قَبْلَ التَّأَكُّدِ مِنَ التَّوَافُقِ بَيْنَ الْوَحَدَاتِ!`,
      svgIllustration: generateMathSvg('clock'),
    });
  } else if (isSci) {
    examples.push({
      id: `${lesson.id}_ex_1`,
      title: 'المثال الأول: تجربة وملاحظة علمية مباشرة',
      badge: 'ملاحظة وتجربة',
      question: `عِنْدَ إِجْرَاءِ التَّجْرِبَةِ التَّعْلِيمِيَّةِ لِدَرْسِ «${cleanTitle}»؛ مَاذَا نُشَاهِدُ عِيَانِيّاً؟`,
      thoughtProcess: `أُحَدِّدُ شُرُوطَ التَّجْرِبَةِ وَالْعَنَاصِرَ الْمُشَارِكَةَ فِيهَا.
أُرَاقِبُ التَّغَيُّرَ الْحَاصِلَ (تَوَهُّجٌ، نُمُوٌّ، تَحَوُّلٌ).
أَرْبِطُ بَيْنَ الْمُشَاهَدَةِ وَالتَّفْسِيرِ الْعِلْمِيِّ.`,
      finalAnswer: `الْمُشَاهَدَةُ الدَّقِيقَةُ: نُلاَحِظُ حُدُوثَ التَّأْثِيرِ الْمُبَاشِرِ كَمَا يُوَضِّحُهُ الرَّسْمُ، مِمَّا يُؤَكِّدُ صِحَّةَ الْفَرَضِيَّةِ الْعِلْمِيَّةِ.`,
      svgIllustration: generateScienceSvg(
        cleanTitle.includes('كهرب') ? 'circuit' : 'plant'
      ),
    });

    examples.push({
      id: `${lesson.id}_ex_2`,
      title: 'المثال الثاني: التفسير والتعليل العلمي الدقيق',
      badge: 'تفسير علمي',
      question: `فَسِّرْ عِلْمِيّاً لِمَاذَا يَحْدُثُ هَذَا الأَمْرُ فِي دَرْسِ «${cleanTitle}»؟`,
      thoughtProcess: `أَبْدَأُ بِكَلِمَةِ «يَعُودُ ذَلِكَ إِلَى...».
أَذْكُرُ دَوْرَ الْعُنْصُرِ الْمَسْؤُولِ عَنِ الظَّاهِرَةِ.
أَصُوغُ اسْتِنْتَاجاً مُخْتَصَراً وَدَقِيقاً.`,
      finalAnswer: `التَّعْلِيلُ السَّلِيمُ: السَّبَبُ هُوَ التَّفَاعُلُ الْحَيَوِيُّ أَوِ الْفِيزْيَائِيُّ الْمُنَظَّمُ الَّذِي يَسْمَحُ بِأَدَاءِ الْوَظِيفَةِ الطَّبِيعِيَّةِ.`,
      svgIllustration: generateScienceSvg('circuit'),
    });

    examples.push({
      id: `${lesson.id}_ex_3`,
      title: 'المثال الثالث: تطبيق بيئي وفي الحياة اليومية',
      badge: 'تطبيق حياتي',
      question: `كَيْفَ نُوَظِّفُ مَا تَعَلَّمْنَاهُ فِي دَرْسِ «${cleanTitle}» لِحِمَايَةِ صِحَّتِنَا أَوْ بِيئَتِنَا؟`,
      thoughtProcess: `أَرْبِطُ الْمَفْهُومَ النَّظَرِيَّ بِسُلُوكٍ حَيَاتِيٍّ إِيجَابِيٍّ.
أَتَذَكَّرُ إِرْشَادَاتِ الْأَمْنِ وَالسَّلاَمَةِ الْمَدْرَسِيَّةِ.`,
      finalAnswer: `السُّلُوكُ الصَّحِيحُ: نَلْتَزِمُ بِالْقَوَاعِدِ الصِّحِّيَّةِ أَوِ الْوِقَائِيَّةِ الَّتِي تَجْعَلُنَا نَسْتَفِيدُ مِنَ الطَّاقَةِ وَالْبِيئَةِ بِأَمَانٍ.`,
      svgIllustration: generateScienceSvg('plant'),
    });
  } else {
    // Languages, Humanities, Islamic/Civic Studies
    examples.push({
      id: `${lesson.id}_ex_1`,
      title: 'المثال الأول: استخراج وتطبيق القاعدة',
      badge: 'تطبيق نموذجي',
      question: `اقْرَأِ الْجُمْلَةَ التَّالِيَةَ وَطَبِّقْ عَلَيْهَا قَاعِدَةَ «${cleanTitle}»:`,
      thoughtProcess: `أَقْرَأُ الْجُمْلَةَ كَامِلَةً بِالتَّشْكِيلِ لِفَهْمِ مَعْنَاهَا.
أُعَيِّنُ الْكَلِمَةَ أَوْ الْمَفْهُومَ الْمَقْصُودَ بِالسُّؤَالِ.
أُطَبِّقُ الْعَلاَمَةَ الإِعْرَابِيَّةَ أَوْ الصِّيغَةَ الْمُنَاسِبَةَ.`,
      finalAnswer: `الْإِجَابَةُ النَّمُوذَجِيَّةُ: نَضْبِطُ الْكَلِمَةَ بِالشَّكْلِ التَّامِّ، مَعَ بَيَانِ مَوْقِعِهَا الصَّحِيحِ فِي الْجُمْلَةِ.`,
    });

    examples.push({
      id: `${lesson.id}_ex_2`,
      title: 'المثال الثاني: صياغة جملة مفيدة وتوظيف',
      badge: 'توظيف وتعبير',
      question: `رَكِّبْ جُمْلَةً مُفِيدَةً مِنْ إِنْشَائِكَ تَتَضَمَّنُ عُنْصُراً مِنْ دَرْسِ «${cleanTitle}».`,
      thoughtProcess: `أَخْتَارُ مَوْضُوعاً قَرِيباً مِنْ حَيَاةِ التِّلْمِيذِ (الْمَدْرَسَةُ، الْأُسْرَةُ، الْوَطَنُ).
أُدْرِجُ فِيهَا الْقَاعِدَةَ بِشَكْلٍ طَبِيعِيٍّ وَسَلِيمٍ.
أَتَأَكَّدُ مِنْ وُجُودِ عَلاَمَاتِ الْوَقْفِ (الْفَاصِلَةُ وَالنُّقْطَةُ).`,
      finalAnswer: `الْجُمْلَةُ الْمُقْتَرَحَةُ: جُمْلَةٌ مُعَبِّرَةٌ وَفَصِيحَةٌ تُوَضِّحُ الْمَعْنَى بِجَلاَءٍ وَتَرْسَخُ فِي الذِّهْنِ.`,
    });

    examples.push({
      id: `${lesson.id}_ex_3`,
      title: 'المثال الثالث: تصحيح الخطأ الشائع في الامتحان',
      badge: 'تصحيح أخطاء',
      question: `حَدِّدِ الْخَطَأَ الْوَارِدَ فِي هَذِهِ الْعِبَارَةِ وَصَحِّحْهُ وِفْقَ مَا دَرَسْتَهُ فِي «${cleanTitle}».`,
      thoughtProcess: `أَقْرَأُ الْعِبَارَةَ بِتَأَنٍّ وَأُلاَحِظُ مَوْضِعَ الْخَلَلِ (حَرَكَةٌ خَاطِئَةٌ أَوْ كَلِمَةٌ غَيْرُ مُنَاسِبَةٍ).
أَسْتَحْضِرُ الْقَاعِدَةَ الصَّحِيحَةَ لِلتَّعْلِيلِ.`,
      finalAnswer: `التَّصْحِيحُ الصَّائِبُ: نُبَدِّلُ الْكَلِمَةَ أَوِ الْحَرَكَةَ الْخَاطِئَةَ بِالصَّحِيحَةِ مَعَ تَعْلِيلٍ مُوجَزٍ وَمُقْنِعٍ.`,
    });
  }

  return {
    lessonId: lesson.id,
    goldenRule,
    examples,
  };
}

export function buildFallbackExtraWorkedExample(
  lesson: OfficialLessonText,
  count: number
): LessonWorkedExample {
  const isMath = isMathSubject(lesson.subject, lesson.title);
  const isSci = isScientificSubject(lesson.subject, lesson.title);
  const cleanTitle = lesson.title.trim();
  const num = count + 1;

  if (isMath) {
    return {
      id: `${lesson.id}_extra_${Date.now()}`,
      title: `مثال تدريبي إضافي (${num}): تدريب تعزيزي للحل السريع`,
      badge: 'تدريب إضافي ⭐',
      isAiGenerated: true,
      question: `تَدْرِيبٌ جَدِيدٌ فِي «${cleanTitle}»: إِذَا تَغَيَّرَتِ الْمُعْطَيَاتُ إِلَى قِيَمٍ جَدِيدَةٍ، كَيْفَ نَحْسُبُ النَّاتِجَ الصَّحِيحَ؟`,
      thoughtProcess: `1. أَقْرَأُ الْمَسْأَلَةَ الْجَدِيدَةَ بِتَمَعُّنٍ.
2. أُطَبِّقُ خُطُوَاتِ الْحَلِّ الَّتِي تَعَلَّمْتُهَا فِي الْأَمْثِلَةِ السَّابِقَةِ.
3. أَقُومُ بِالْعَمَلِيَّةِ الْحِسَابِيَّةِ بِدِقَّةٍ.`,
      finalAnswer: `النَّتِيجَةُ الْمُحَقَّقَةُ: نَصِلُ لِلْحَلِّ الدَّقِيقِ بِسُهُولَةٍ بَعْدَ التَّمَرُّنِ الْمُسْتَمِرِّ!`,
      svgIllustration: generateMathSvg('geometry'),
    };
  }

  if (isSci) {
    return {
      id: `${lesson.id}_extra_${Date.now()}`,
      title: `مثال تدريبي إضافي (${num}): وضعية علمية لاختبار الذكاء`,
      badge: 'تدريب إضافي ⭐',
      isAiGenerated: true,
      question: `سُؤَالٌ اسْتِنْتَاجِيٌّ فِي «${cleanTitle}»: مَاذَا يَحْدُثُ إِذَا قُمْنَا بِتَغْيِيرِ أَحَدِ شُرُوطِ التَّجْرِبَةِ؟`,
      thoughtProcess: `1. أَتَذَكَّرُ دَوْرَ الْعُنْصُرِ الَّذِي تَمَّ تَغْيِيرُهُ.
2. أَتَوَقَّعُ النَّتِيجَةَ الْمَنْطِقِيَّةَ بِنَاءً عَلَى الْقَاعِدَةِ الْعِلْمِيَّةِ.`,
      finalAnswer: `الِاسْتِنْتَاجُ الْعِلْمِيُّ: نُلاَحِظُ تَغَيُّرَ النَّتِيجَةِ مُبَاشَرَةً، مِمَّا يُبَرْهِنُ أَهَمِّيَّةَ كُلِّ عُنْصُرٍ فِي النِّظَامِ.`,
      svgIllustration: generateScienceSvg('circuit'),
    };
  }

  return {
    id: `${lesson.id}_extra_${Date.now()}`,
    title: `مثال تدريبي إضافي (${num}): تمرين ترسيخي للقاعدة`,
    badge: 'تدريب إضافي ⭐',
    isAiGenerated: true,
    question: `تَدْرِيبٌ لُغَوِيٌّ جَدِيدٌ حَوْلَ دَرْسِ «${cleanTitle}»: هَلْ يُمْكِنُكَ إِعَادَةُ صِيَاغَةِ الْجُمْلَةِ بِأُسْلُوبِكَ الْخَاصِّ؟`,
    thoughtProcess: `1. أُحَافِظُ عَلَى الْمَعْنَى الْأَصْلِيِّ.
2. أُوَظِّفُ الْكَلِمَاتِ الصَّحِيحَةَ مَضْبُوطَةً بِالشَّكْلِ التَّامِّ.`,
    finalAnswer: `الصِّيَاغَةُ النَّمُوذَجِيَّةُ: جُمْلَةٌ جَدِيدَةٌ وَسَلِيمَةٌ تُؤَكِّدُ اسْتِيعَابَكَ التَّامَّ لِلْقَاعِدَةِ!`,
  };
}
