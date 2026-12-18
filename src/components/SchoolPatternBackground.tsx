import React from 'react';

export const SchoolPatternBackground: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Warm joyful ambient gradient washes */}
      <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#FEF3C7]/45 blur-3xl" />
      <div className="absolute top-1/3 -left-24 w-80 h-80 rounded-full bg-[#DBEAFE]/40 blur-3xl" />
      <div className="absolute -bottom-24 right-1/4 w-96 h-96 rounded-full bg-[#DCFCE7]/40 blur-3xl" />

      {/* Subtle inline SVG school motifs (stars, pencils, geometric shapes, ruler, book) */}
      <svg
        className="w-full h-full opacity-[0.07]"
        xmlns="http://www.w3.org/2000/svg"
        width="100%"
        height="100%"
      >
        <defs>
          <pattern
            id="school-motifs-pattern"
            x="0"
            y="0"
            width="280"
            height="280"
            patternUnits="userSpaceOnUse"
          >
            {/* 5-point Star */}
            <polygon
              points="45,18 51,32 66,33 54,43 58,58 45,50 32,58 36,43 24,33 39,32"
              fill="#F59E0B"
              stroke="#D97706"
              strokeWidth="1.5"
            />
            {/* Pencil */}
            <g transform="translate(175 28) rotate(-25)">
              <rect x="0" y="0" width="44" height="12" rx="2" fill="#2563EB" opacity="0.8" />
              <polygon points="44,0 56,6 44,12" fill="#FBBF24" />
              <polygon points="52,4 56,6 52,8" fill="#1E293B" />
              <rect x="-7" y="0" width="7" height="12" rx="2" fill="#EC4899" />
            </g>
            {/* Right Triangle / Set Square */}
            <polygon
              points="110,145 155,145 110,105"
              fill="none"
              stroke="#16A34A"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <polygon
              points="119,137 134,137 119,123"
              fill="none"
              stroke="#16A34A"
              strokeWidth="1.5"
            />
            {/* Open Book */}
            <g transform="translate(205 165)">
              <path
                d="M0 6 C10 0 20 0 26 6 L26 32 C20 26 10 26 0 32 Z"
                fill="#EDE9FE"
                stroke="#7C3AED"
                strokeWidth="2"
              />
              <path
                d="M52 6 C42 0 32 0 26 6 L26 32 C32 26 42 26 52 32 Z"
                fill="#EDE9FE"
                stroke="#7C3AED"
                strokeWidth="2"
              />
            </g>
            {/* Geometry Circle & Spark */}
            <circle cx="52" cy="218" r="16" fill="none" stroke="#EA580C" strokeWidth="2.2" />
            <circle cx="52" cy="218" r="3.5" fill="#EA580C" />
            <path
              d="M235 90 L240 100 L250 105 L240 110 L235 120 L230 110 L220 105 L230 100 Z"
              fill="#059669"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#school-motifs-pattern)" />
      </svg>
    </div>
  );
};
