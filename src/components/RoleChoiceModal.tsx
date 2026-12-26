import { useEffect, useState } from 'react';
import { ArrowLeft, Briefcase, Eye } from 'lucide-react';

interface RoleChoiceModalProps {
  open: boolean;
  plaintiffName: string;
  defendantName: string;
  accusation: string;
  onChoose: (role: 'witness' | 'lawyer_plaintiff' | 'lawyer_defendant') => void;
}

export function RoleChoiceModal({
  open,
  plaintiffName,
  defendantName,
  accusation,
  onChoose,
}: RoleChoiceModalProps) {
  const [step, setStep] = useState<'main' | 'lawyer_side'>('main');

  useEffect(() => {
    if (open) setStep('main');
  }, [open, plaintiffName, defendantName, accusation]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.72)' }}
    >
      <div
        className="w-full max-w-md rounded-2xl border-2 border-[#d4a24c]/55 p-6 text-center shadow-2xl space-y-4"
        style={{ backgroundColor: 'rgba(22, 16, 13, 0.97)' }}
      >
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#d4a24c]">
          {step === 'main' ? 'Choose Your Role' : 'Pick Who To Defend'}
        </div>

        <div className="space-y-1">
          <div className="font-display text-2xl font-bold text-[#fff8ef]">
            {step === 'main' ? 'Witness or Lawyer?' : 'Represent Which Side?'}
          </div>
          <p className="text-xs text-[#d6c8b6] italic line-clamp-2">
            {plaintiffName} vs {defendantName}: “{accusation}”
          </p>
        </div>

        {step === 'main' ? (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => onChoose('witness')}
              className="rounded-xl bg-[#274b36] hover:bg-[#316145] border-2 border-[#6f9c72] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95 flex flex-col items-center gap-1"
            >
              <Eye className="w-5 h-5 text-emerald-200" />
              <span>WITNESS</span>
              <span className="text-[10px] font-normal text-emerald-100/80">
                Watch &amp; testify
              </span>
            </button>
            <button
              type="button"
              onClick={() => setStep('lawyer_side')}
              className="rounded-xl bg-[#244263] hover:bg-[#2d537d] border-2 border-[#6398d4] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95 flex flex-col items-center gap-1"
            >
              <Briefcase className="w-5 h-5 text-sky-200" />
              <span>LAWYER</span>
              <span className="text-[10px] font-normal text-sky-100/80">
                Choose who to back
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChoose('lawyer_plaintiff')}
                className="rounded-xl bg-[#23476d] hover:bg-[#2c5a8a] border-2 border-[#5b9be0] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
              >
                <div className="truncate">{plaintiffName}</div>
                <div className="text-[10px] font-normal text-sky-100/80 mt-1">
                  Plaintiff (Suer)
                </div>
              </button>
              <button
                type="button"
                onClick={() => onChoose('lawyer_defendant')}
                className="rounded-xl bg-[#6e2a24] hover:bg-[#8a342d] border-2 border-[#d96c60] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
              >
                <div className="truncate">{defendantName}</div>
                <div className="text-[10px] font-normal text-red-100/80 mt-1">
                  Defendant (Sued)
                </div>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setStep('main')}
              className="inline-flex items-center gap-1.5 text-xs text-[#cbbca6] hover:text-[#f5efe4] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
