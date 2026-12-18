export interface SubjectTheme {
  id: string;
  label: string;
  icon: string;
  primaryHex: string;
  darkHex: string;
  pastelHex: string;
  borderHex: string;
  badgeBgClass: string;
  badgeTextClass: string;
  borderClass: string;
  pastelBgClass: string;
  activeButtonClass: string;
  ringClass: string;
}

const MATH_THEME: SubjectTheme = {
  id: 'math',
  label: 'الرياضيات',
  icon: '📐',
  primaryHex: '#2563EB',
  darkHex: '#1D4ED8',
  pastelHex: '#EFF6FF',
  borderHex: '#93C5FD',
  badgeBgClass: 'bg-[#2563EB]',
  badgeTextClass: 'text-[#1D4ED8]',
  borderClass: 'border-[#2563EB]',
  pastelBgClass: 'bg-[#EFF6FF]',
  activeButtonClass: 'bg-[#2563EB] text-white border-[#2563EB]',
  ringClass: 'ring-[#2563EB]/25',
};

const ARABIC_THEME: SubjectTheme = {
  id: 'arabic',
  label: 'اللغة العربية',
  icon: '📖',
  primaryHex: '#16A34A',
  darkHex: '#15803D',
  pastelHex: '#F0FDF4',
  borderHex: '#86EFAC',
  badgeBgClass: 'bg-[#16A34A]',
  badgeTextClass: 'text-[#15803D]',
  borderClass: 'border-[#16A34A]',
  pastelBgClass: 'bg-[#F0FDF4]',
  activeButtonClass: 'bg-[#16A34A] text-white border-[#16A34A]',
  ringClass: 'ring-[#16A34A]/25',
};

const SCIENCE_THEME: SubjectTheme = {
  id: 'science',
  label: 'العلوم',
  icon: '🔬',
  primaryHex: '#7C3AED',
  darkHex: '#6D28D9',
  pastelHex: '#F5F3FF',
  borderHex: '#C4B5FD',
  badgeBgClass: 'bg-[#7C3AED]',
  badgeTextClass: 'text-[#6D28D9]',
  borderClass: 'border-[#7C3AED]',
  pastelBgClass: 'bg-[#F5F3FF]',
  activeButtonClass: 'bg-[#7C3AED] text-white border-[#7C3AED]',
  ringClass: 'ring-[#7C3AED]/25',
};

const FRENCH_THEME: SubjectTheme = {
  id: 'french',
  label: 'اللغة الفرنسية',
  icon: '🥐',
  primaryHex: '#DB2777',
  darkHex: '#BE185D',
  pastelHex: '#FDF2F8',
  borderHex: '#F9A8D4',
  badgeBgClass: 'bg-[#DB2777]',
  badgeTextClass: 'text-[#BE185D]',
  borderClass: 'border-[#DB2777]',
  pastelBgClass: 'bg-[#FDF2F8]',
  activeButtonClass: 'bg-[#DB2777] text-white border-[#DB2777]',
  ringClass: 'ring-[#DB2777]/25',
};

const ENGLISH_THEME: SubjectTheme = {
  id: 'english',
  label: 'اللغة الإنجليزية',
  icon: '🌐',
  primaryHex: '#EA580C',
  darkHex: '#C2410C',
  pastelHex: '#FFF7ED',
  borderHex: '#FDBA74',
  badgeBgClass: 'bg-[#EA580C]',
  badgeTextClass: 'text-[#C2410C]',
  borderClass: 'border-[#EA580C]',
  pastelBgClass: 'bg-[#FFF7ED]',
  activeButtonClass: 'bg-[#EA580C] text-white border-[#EA580C]',
  ringClass: 'ring-[#EA580C]/25',
};

const HISTORY_GEO_THEME: SubjectTheme = {
  id: 'history_geo',
  label: 'التاريخ والجغرافيا',
  icon: '🧭',
  primaryHex: '#D97706',
  darkHex: '#B45309',
  pastelHex: '#FFFBEB',
  borderHex: '#FCD34D',
  badgeBgClass: 'bg-[#D97706]',
  badgeTextClass: 'text-[#B45309]',
  borderClass: 'border-[#D97706]',
  pastelBgClass: 'bg-[#FFFBEB]',
  activeButtonClass: 'bg-[#D97706] text-white border-[#D97706]',
  ringClass: 'ring-[#D97706]/25',
};

const ISLAMIC_THEME: SubjectTheme = {
  id: 'islamic',
  label: 'التربية الإسلامية',
  icon: '🕌',
  primaryHex: '#059669',
  darkHex: '#047857',
  pastelHex: '#ECFDF5',
  borderHex: '#6EE7B7',
  badgeBgClass: 'bg-[#059669]',
  badgeTextClass: 'text-[#047857]',
  borderClass: 'border-[#059669]',
  pastelBgClass: 'bg-[#ECFDF5]',
  activeButtonClass: 'bg-[#059669] text-white border-[#059669]',
  ringClass: 'ring-[#059669]/25',
};

const CIVICS_DEFAULT_THEME: SubjectTheme = {
  id: 'civics',
  label: 'التربية المدنية',
  icon: '🏛️',
  primaryHex: '#B45309',
  darkHex: '#92400E',
  pastelHex: '#FEF3C7',
  borderHex: '#FDE68A',
  badgeBgClass: 'bg-[#B45309]',
  badgeTextClass: 'text-[#92400E]',
  borderClass: 'border-[#B45309]',
  pastelBgClass: 'bg-[#FEF3C7]',
  activeButtonClass: 'bg-[#B45309] text-white border-[#B45309]',
  ringClass: 'ring-[#B45309]/25',
};

export function getSubjectTheme(rawSubject: string): SubjectTheme {
  const s = (rawSubject || '').trim().toLowerCase();
  if (/رياضي|منطق|هندس|تسيير|اقتصاد|math/.test(s)) return MATH_THEME;
  if (/عربي|قواعد|أساليب|كتابة|قراءة|تعبير/.test(s)) return ARABIC_THEME;
  if (/إسلامي|اسلامي/.test(s)) return ISLAMIC_THEME;
  if (/تاريخ|جغرافيا/.test(s)) return HISTORY_GEO_THEME;
  if (/مدنية/.test(s)) return CIVICS_DEFAULT_THEME;
  if (/فرنس|français|francais|french/.test(s)) return FRENCH_THEME;
  if (/إنجليز|انجليز|english/.test(s)) return ENGLISH_THEME;
  if (/علوم|علمية|فيزياء|تكنولوجيا|آلي|معلوماتية/.test(s)) return SCIENCE_THEME;
  return ARABIC_THEME;
}
