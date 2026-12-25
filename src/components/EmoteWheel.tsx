import React, { useEffect } from 'react';
import { EmoteKind } from '../game/types';

interface EmoteWheelProps {
  open: boolean;
  onSelect: (emote: EmoteKind) => void;
  onClose: () => void;
}

interface EmoteOption {
  id: EmoteKind;
  label: string;
  sublabel: string;
  emoji: string;
  accent: string;
  posClass: string;
}

const EMOTES: EmoteOption[] = [
  {
    id: 'cry',
    label: 'CRY',
    sublabel: 'Sob & tears',
    emoji: '😭',
    accent: '#60a5fa',
    posClass: 'top-3 left-1/2 -translate-x-1/2',
  },
  {
    id: 'laugh',
    label: 'LAUGH',
    sublabel: 'Crack up',
    emoji: '😂',
    accent: '#fbbf24',
    posClass: 'bottom-7 left-3',
  },
  {
    id: 'uwu',
    label: 'UWU',
    sublabel: 'UWU! ✨',
    emoji: '🥺',
    accent: '#f472b6',
    posClass: 'bottom-7 right-3',
  },
];

export const EmoteWheel: React.FC<EmoteWheelProps> = ({ open, onSelect, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      } else if (e.code === 'Digit1' || e.code === 'Numpad1' || e.key === '1') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onSelect('cry');
        onClose();
      } else if (e.code === 'Digit2' || e.code === 'Numpad2' || e.key === '2') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onSelect('laugh');
        onClose();
      } else if (e.code === 'Digit3' || e.code === 'Numpad3' || e.key === '3') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onSelect('uwu');
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onSelect, onClose]);

  if (!open) return null;

  return (
    <div
      data-emote-wheel="1"
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(10, 8, 6, 0.58)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-[340px] h-[340px] select-none">
        {/* Outer radial ring */}
        <div
          className="absolute inset-0 rounded-full border-2 shadow-2xl"
          style={{
            background: 'radial-gradient(circle, rgba(36,26,20,0.96) 0%, rgba(18,13,10,0.96) 72%)',
            borderColor: 'rgba(217, 179, 108, 0.48)',
            boxShadow: '0 22px 60px rgba(0,0,0,0.72), inset 0 0 36px rgba(217,179,108,0.1)',
          }}
        />

        {/* Decorative spoke dividers */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 340 340"
          aria-hidden="true"
        >
          <circle
            cx="170"
            cy="170"
            r="128"
            fill="none"
            stroke="rgba(217,179,108,0.16)"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <line x1="170" y1="170" x2="170" y2="14" stroke="rgba(217,179,108,0.14)" strokeWidth="1" />
          <line x1="170" y1="170" x2="36" y2="250" stroke="rgba(217,179,108,0.14)" strokeWidth="1" />
          <line x1="170" y1="170" x2="304" y2="250" stroke="rgba(217,179,108,0.14)" strokeWidth="1" />
        </svg>

        {/* Center close hub */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92px] h-[92px] rounded-full border flex flex-col items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
          style={{
            background: 'rgba(24, 18, 14, 0.98)',
            borderColor: 'rgba(217, 179, 108, 0.55)',
          }}
        >
          <span className="text-[11px] font-bold tracking-[0.2em] text-amber-200/90 uppercase">
            Emotes
          </span>
          <span className="mt-1 text-[10px] text-amber-100/55">ESC / B</span>
        </button>

        {/* Radial emote slices */}
        {EMOTES.map((em, idx) => (
          <button
            key={em.id}
            type="button"
            onClick={() => {
              onSelect(em.id);
              onClose();
            }}
            className={`absolute ${em.posClass} w-[112px] h-[112px] rounded-full border-2 flex flex-col items-center justify-center gap-0.5 transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer shadow-xl`}
            style={{
              background: 'rgba(30, 22, 18, 0.98)',
              borderColor: em.accent,
              boxShadow: `0 8px 26px rgba(0,0,0,0.55), inset 0 0 18px ${em.accent}22`,
            }}
          >
            <span className="text-3xl leading-none" role="img" aria-label={em.label}>
              {em.emoji}
            </span>
            <span className="mt-1 text-xs font-extrabold tracking-wider text-white">
              {em.label}
            </span>
            <span className="text-[10px] text-white/65">{em.sublabel}</span>
            <span
              className="absolute -bottom-2 px-1.5 py-0.5 rounded text-[9px] font-bold"
              style={{ background: em.accent, color: '#140f0c' }}
            >
              {idx + 1}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
