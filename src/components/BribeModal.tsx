import { useEffect, useState } from 'react';
import { Banknote } from 'lucide-react';

interface BribeModalProps {
  open: boolean;
  judgeName: string;
  onBribe: (amount: number) => void;
  onClose: () => void;
}

const PRESETS = [100, 500, 1000, 5000, 25000, 100000];

export function BribeModal({ open, judgeName, onBribe, onClose }: BribeModalProps) {
  const [amount, setAmount] = useState(1000);

  useEffect(() => {
    if (open) setAmount(1000);
  }, [open, judgeName]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.52)' }}
    >
      <div
        className="w-full max-w-md rounded-2xl border-2 border-emerald-400/65 p-6 text-center shadow-2xl space-y-4 select-none"
        style={{ backgroundColor: 'rgba(14, 24, 18, 0.97)' }}
      >
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
          Shh… Under The Table
        </div>

        <div className="font-display text-2xl font-bold text-[#fff8ef]">
          Judge {judgeName} Wants a Bribe
        </div>

        {/* Big live dollar readout */}
        <div className="rounded-xl bg-black/40 border border-emerald-400/30 py-3 px-4">
          <div className="text-4xl font-mono-tabular font-black text-emerald-300">
            ${amount.toLocaleString()}
          </div>
          <div className="text-[10px] text-emerald-100/60 mt-1">
            Slide or click an amount with your mouse
          </div>
        </div>

        {/* Slider controlled by mouse */}
        <input
          type="range"
          min={10}
          max={100000}
          step={10}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
          className="w-full accent-emerald-400 cursor-pointer h-2.5 rounded-lg"
        />

        {/* Quick-pick cash buttons */}
        <div className="grid grid-cols-3 gap-2">
          {PRESETS.map((val) => (
            <button
              key={val}
              type="button"
              onClick={() => setAmount(val)}
              className={`rounded-lg py-1.5 text-xs font-mono-tabular font-bold border cursor-pointer transition-colors ${
                amount === val
                  ? 'bg-emerald-500/30 border-emerald-300 text-white'
                  : 'bg-white/5 border-white/15 text-emerald-100/85 hover:bg-emerald-500/15'
              }`}
            >
              ${val.toLocaleString()}
            </button>
          ))}
        </div>

        {/* BIG BRIBE BUTTON */}
        <button
          type="button"
          onClick={() => onBribe(amount)}
          className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-[#07190f] font-black text-xl py-4 shadow-xl border-2 border-emerald-200 cursor-pointer flex items-center justify-center gap-2 transition-transform hover:scale-[1.02]"
        >
          <Banknote className="w-6 h-6" />
          <span>BRIBE ${amount.toLocaleString()}</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="text-xs text-emerald-100/55 hover:text-white cursor-pointer"
        >
          Refuse
        </button>
      </div>
    </div>
  );
}
