import React, { useMemo } from 'react';
import { sanitizeSvgDiagram } from '../utils/sanitizeSvg';

interface SvgDiagramFrameProps {
  svg?: string;
  caption?: string;
}

export const SvgDiagramFrame: React.FC<SvgDiagramFrameProps> = ({ svg, caption }) => {
  const safeSvg = useMemo(() => sanitizeSvgDiagram(svg), [svg]);
  if (!safeSvg) return null;

  return (
    <figure className="my-2.5 p-3 rounded-xl bg-white border border-[#CBD5E1] print:border-[#94A3B8] flex flex-col items-center justify-center gap-2 print-avoid-break">
      <div
        dir="ltr"
        className="w-full max-w-[440px] mx-auto [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[260px] [&>svg]:block"
        dangerouslySetInnerHTML={{ __html: safeSvg }}
      />
      {caption?.trim() && (
        <figcaption dir="auto" className="text-[11px] sm:text-xs font-semibold text-[#1E293B] text-center">
          {caption.trim()}
        </figcaption>
      )}
    </figure>
  );
};
