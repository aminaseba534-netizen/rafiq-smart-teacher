import React, { useState } from 'react';
import { FileText, Trash2, Search, Eye } from 'lucide-react';
import type { PedagogicalMemo } from '../types';

interface ArchiveViewProps {
  memos: PedagogicalMemo[];
  onSelectMemo: (memo: PedagogicalMemo) => void;
  onDeleteMemo: (memoId: string) => Promise<void>;
}

export const ArchiveView: React.FC<ArchiveViewProps> = ({
  memos,
  onSelectMemo,
  onDeleteMemo,
}) => {
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = memos.filter((m) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      m.title.toLowerCase().includes(q) ||
      m.subject.toLowerCase().includes(q) ||
      m.level.toLowerCase().includes(q)
    );
  });

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await onDeleteMemo(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-[#065F46]">أرشيفي البيداغوجي</h2>
          <p className="text-xs sm:text-sm text-[#52605B]">
            جميع المذكرات التي قمت بتوليدها محفوظة هنا للرجوع إليها وتحميلها كملف PDF في أي وقت.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#52605B] absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالعنوان أو المادة أو المستوى..."
            className="w-full min-h-[44px] pr-9 pl-3 py-2 bg-white border border-[#D6CFC0] rounded-xl text-sm focus:outline-none focus:border-[#065F46]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#FAF8F5] border border-[#E5DFD3] text-[#065F46] flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="font-serif text-lg font-bold text-[#1A2421]">
            {memos.length === 0 ? 'لا توجد مذكرات محفوظة بعد' : 'لم يتم العثور على نتائج'}
          </h3>
          <p className="text-sm text-[#52605B] max-w-md mx-auto">
            ابدأ من تبويب «المذكرة» لإنشاء أول مذكرة بيداغوجية مطابقة للجيل الثاني وحفظها تلقائياً في أرشيفك.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((memo) => (
            <div
              key={memo.id}
              className="bg-white border border-[#E5DFD3] rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#065F46]/40 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="text-xs text-[#52605B] flex items-center gap-1.5">
                  <span>{memo.subject}</span>
                  <span aria-hidden="true">·</span>
                  <span>{memo.level}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{memo.duration}</span>
                </div>
                <h3 className="font-serif text-lg font-bold text-[#1A2421] leading-snug">
                  {memo.title}
                </h3>
                <p className="text-xs text-[#52605B] line-clamp-2">
                  {memo.identityCard?.targetCompetency}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E5DFD3]">
                <button
                  type="button"
                  onClick={() => onSelectMemo(memo)}
                  className="min-h-[40px] px-3.5 py-1.5 bg-[#065F46] hover:bg-[#047857] text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                >
                  <Eye className="w-4 h-4" />
                  <span>فتح ومعاينة</span>
                </button>

                <button
                  type="button"
                  disabled={deletingId === memo.id}
                  onClick={() => handleDelete(memo.id)}
                  aria-label="حذف المذكرة"
                  className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 text-[#52605B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-xl inline-flex items-center justify-center transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
