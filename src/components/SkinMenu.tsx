import React, { useEffect } from 'react';
import {
  HAIR_COLOR_HEX,
  HairColorOption,
  PlayerGender,
  PlayerSkin,
} from '../game/types';

interface SkinMenuProps {
  open: boolean;
  skin: PlayerSkin;
  furryUnlocked: boolean;
  onChange: (skin: PlayerSkin) => void;
  onClose: () => void;
}

const HAIR_OPTIONS: { id: HairColorOption; label: string }[] = [
  { id: 'grey', label: 'Grey' },
  { id: 'brown', label: 'Brown' },
  { id: 'blond', label: 'Blond' },
  { id: 'orange', label: 'Orange' },
];

export const SkinMenu: React.FC<SkinMenuProps> = ({
  open,
  skin,
  furryUnlocked,
  onChange,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const setGender = (gender: PlayerGender) => {
    onChange({ ...skin, gender });
  };

  const setHair = (hairColor: HairColorOption) => {
    onChange({ ...skin, hairColor, furry: false });
  };

  const toggleFurry = () => {
    if (skin.furry) {
      onChange({ ...skin, furry: false });
    } else {
      onChange({ ...skin, furry: true, hairColor: 'brown' });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 8, 6, 0.62)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border p-6 shadow-2xl text-amber-50 select-none"
        style={{
          background: 'rgba(22, 16, 13, 0.96)',
          borderColor: 'rgba(217, 179, 108, 0.45)',
          boxShadow: '0 24px 70px rgba(0,0,0,0.72)',
        }}
      >
        <div className="flex items-center justify-between border-b border-amber-200/15 pb-3 mb-5">
          <div>
            <h2 className="text-lg font-extrabold tracking-wide text-amber-100">
              Skin Wardrobe
            </h2>
            <p className="text-xs text-amber-100/60 mt-0.5">
              Changes update live in the courtroom
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-bold border border-amber-200/25 hover:bg-amber-100/10 cursor-pointer"
          >
            Done (Z)
          </button>
        </div>

        {/* Gender */}
        <div className="mb-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200/75 mb-2.5">
            Style
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(['boy', 'girl'] as PlayerGender[]).map((g) => {
              const active = skin.gender === g;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGender(g)}
                  className="py-3 px-4 rounded-xl border-2 text-left transition-all cursor-pointer"
                  style={{
                    background: active ? 'rgba(217, 179, 108, 0.2)' : 'rgba(14, 10, 8, 0.8)',
                    borderColor: active ? '#e5b963' : 'rgba(255,255,255,0.12)',
                  }}
                >
                  <div className="text-sm font-extrabold capitalize text-white">
                    {g === 'boy' ? '🧑 Boy' : '👧 Girl'}
                  </div>
                  <div className="text-[11px] text-amber-100/60 mt-0.5">
                    {g === 'boy' ? 'Classic courtroom suit' : 'Bouncy twin ponytails'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hair Color */}
        <div className="mb-5">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200/75 mb-2.5">
            Hair Color
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {HAIR_OPTIONS.map((opt) => {
              const active = !skin.furry && skin.hairColor === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHair(opt.id)}
                  className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border-2 transition-all cursor-pointer"
                  style={{
                    background: active ? 'rgba(217, 179, 108, 0.18)' : 'rgba(14, 10, 8, 0.8)',
                    borderColor: active ? '#e5b963' : 'rgba(255,255,255,0.12)',
                  }}
                >
                  <span
                    className="w-6 h-6 rounded-full border border-white/40 shrink-0 shadow-inner"
                    style={{
                      backgroundColor: `#${HAIR_COLOR_HEX[opt.id].toString(16).padStart(6, '0')}`,
                    }}
                  />
                  <span className="text-sm font-bold text-white">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Secret Furry Skin (only shown once unlocked with B + E) */}
        {furryUnlocked && (
          <div className="pt-4 border-t border-amber-200/15">
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-sky-300 mb-2.5">
              Secret Unlocked
            </div>
            <button
              type="button"
              onClick={toggleFurry}
              className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl border-2 transition-all cursor-pointer"
              style={{
                background: skin.furry
                  ? 'linear-gradient(135deg, rgba(120,76,46,0.55), rgba(56,189,248,0.28))'
                  : 'rgba(14, 10, 8, 0.85)',
                borderColor: skin.furry ? '#38bdf8' : 'rgba(120, 180, 255, 0.35)',
              }}
            >
              <div className="text-left">
                <div className="text-sm font-extrabold text-white flex items-center gap-2">
                  <span>🐱 Furry Skin</span>
                  {skin.furry && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-400 text-slate-950 font-black">
                      ON
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-amber-100/70 mt-0.5">
                  Brown hair, cat ears, bright blue eyes & plush tail
                </div>
              </div>
              <span className="text-xs font-bold text-sky-200">
                {skin.furry ? 'Remove' : 'Equip'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
