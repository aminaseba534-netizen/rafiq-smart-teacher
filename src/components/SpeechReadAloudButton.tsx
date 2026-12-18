import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Square, Volume2 } from 'lucide-react';
import { detectForeignLanguage } from '../constants/grades';
import {
  pickBestSpeechVoice,
  SPEECH_PITCH,
  SPEECH_RATE,
  splitTextIntoSpeechChunks,
  SupportedSpeechLang,
} from '../utils/speechSynthesis';

interface SpeechReadAloudButtonProps {
  text: string;
  subject?: string;
  label?: string;
  compact?: boolean;
  darkSurface?: boolean;
  className?: string;
}

type SpeechStatus = 'idle' | 'playing' | 'paused';

function resolveSpeechLang(subject: string, text: string): SupportedSpeechLang {
  const foreign = detectForeignLanguage(subject);
  if (foreign === 'fr') return 'fr-FR';
  if (foreign === 'en') return 'en-US';

  const trimmed = text.trim();
  const hasArabic = /[\u0600-\u06FF]/.test(trimmed);
  if (!hasArabic && /[a-zA-Z]/.test(trimmed)) {
    if (/[àâçéèêëîïôûùüÿœæ]/i.test(trimmed) || /\b(le|la|les|des|est|dans|avec|pour)\b/i.test(trimmed)) {
      return 'fr-FR';
    }
    return 'en-US';
  }
  return 'ar-SA';
}

export const SpeechReadAloudButton: React.FC<SpeechReadAloudButtonProps> = ({
  text,
  subject = '',
  label = 'استمع للنص 🔊',
  compact = false,
  darkSurface = false,
  className = '',
}) => {
  const [status, setStatus] = useState<SpeechStatus>('idle');
  const [supported, setSupported] = useState(true);
  const cancelledRef = useRef(false);
  const chunkIndexRef = useRef(0);
  const chunksRef = useRef<string[]>([]);

  useEffect(() => {
    const isSupported =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';
    setSupported(isSupported);
  }, []);

  const stopSpeech = () => {
    cancelledRef.current = true;
    chunkIndexRef.current = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel errors
      }
    }
    setStatus('idle');
  };

  useEffect(() => {
    stopSpeech();
    return () => {
      stopSpeech();
    };
  }, [text, subject]);

  const speakNextChunk = (langCode: SupportedSpeechLang) => {
    if (cancelledRef.current) return;
    const chunks = chunksRef.current;
    const idx = chunkIndexRef.current;
    if (idx >= chunks.length) {
      setStatus('idle');
      chunkIndexRef.current = 0;
      return;
    }

    const utterance = new SpeechSynthesisUtterance(chunks[idx]);
    utterance.lang = langCode;
    utterance.rate = SPEECH_RATE;
    utterance.pitch = SPEECH_PITCH;
    const voice = pickBestSpeechVoice(langCode);
    if (voice) {
      utterance.voice = voice;
    }

    utterance.onend = () => {
      if (cancelledRef.current) return;
      chunkIndexRef.current += 1;
      speakNextChunk(langCode);
    };

    utterance.onerror = () => {
      if (cancelledRef.current) return;
      setStatus('idle');
      chunkIndexRef.current = 0;
    };

    window.speechSynthesis.speak(utterance);
  };

  const handleTogglePlayPause = () => {
    if (!supported || !text.trim()) return;

    if (status === 'playing') {
      try {
        window.speechSynthesis.pause();
        setStatus('paused');
      } catch {
        stopSpeech();
      }
      return;
    }

    if (status === 'paused') {
      try {
        window.speechSynthesis.resume();
        setStatus('playing');
      } catch {
        stopSpeech();
      }
      return;
    }

    // Start fresh playback
    try {
      window.speechSynthesis.cancel();
      const chunks = splitTextIntoSpeechChunks(text);
      if (chunks.length === 0) return;
      chunksRef.current = chunks;
      chunkIndexRef.current = 0;
      cancelledRef.current = false;
      const langCode = resolveSpeechLang(subject, text);
      setStatus('playing');
      speakNextChunk(langCode);
    } catch {
      setStatus('idle');
    }
  };

  if (!supported || !text.trim()) return null;

  const baseIdleStyle = darkSurface
    ? 'bg-white/15 hover:bg-white/25 text-white border-white/25'
    : 'bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] border-[#93C5FD]';

  const activeStyle = darkSurface
    ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white border-[#93C5FD]'
    : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-[#1D4ED8]';

  return (
    <div className={`inline-flex items-center gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={handleTogglePlayPause}
        className={`${
          compact ? 'min-h-[36px] px-3 py-1.5 text-xs' : 'min-h-[42px] px-3.5 py-2 text-xs sm:text-sm'
        } rounded-xl border font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          status === 'idle' ? baseIdleStyle : activeStyle
        }`}
      >
        {status === 'playing' ? (
          <>
            <Pause className="w-4 h-4 shrink-0" />
            <span>إيقاف مؤقت</span>
          </>
        ) : status === 'paused' ? (
          <>
            <Play className="w-4 h-4 shrink-0" />
            <span>استئناف القراءة</span>
          </>
        ) : (
          <>
            <Volume2 className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </>
        )}
      </button>

      {status !== 'idle' && (
        <button
          type="button"
          onClick={stopSpeech}
          aria-label="إيقاف القراءة الصوتية"
          title="إيقاف القراءة"
          className={`${
            compact ? 'min-h-[36px] w-9' : 'min-h-[42px] w-10'
          } rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer ${
            darkSurface
              ? 'bg-white/15 hover:bg-white/25 text-white border-white/25'
              : 'bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border-[#FECACA]'
          }`}
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>
      )}
    </div>
  );
};
