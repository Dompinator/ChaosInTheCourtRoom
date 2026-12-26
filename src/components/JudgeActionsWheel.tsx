import React, { useEffect, useState } from 'react';
import { ROLE_LABELS, type PlayerState } from '../game/types';

interface JudgeActionsWheelProps {
  open: boolean;
  preselectedTargetId: string | null;
  players: PlayerState[];
  judgeId: string | null;
  plaintiffId: string | null;
  defendantId: string | null;
  lieDetectorActive: boolean;
  bribeActive: boolean;
  onStartLieDetector: (targetId: string) => void;
  onStartBribe: (targetId: string) => void;
  onToggleMagnet: (targetId: string) => void;
  onReturnBench: () => void;
  onClose: () => void;
}

const isMagnetEligible = (p: PlayerState): boolean =>
  p.role === 'witness' || p.role === 'lawyer_plaintiff' || p.role === 'lawyer_defendant';

export const JudgeActionsWheel: React.FC<JudgeActionsWheelProps> = ({
  open,
  preselectedTargetId,
  players,
  judgeId,
  plaintiffId,
  defendantId,
  lieDetectorActive,
  bribeActive,
  onStartLieDetector,
  onStartBribe,
  onToggleMagnet,
  onReturnBench,
  onClose,
}) => {
  const [step, setStep] = useState<'actions' | 'pick_lie' | 'pick_bribe' | 'pick_magnet'>('actions');

  useEffect(() => {
    if (open) {
      setStep('actions');
    }
  }, [open, preselectedTargetId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyQ') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const nonJudgePlayers = players.filter((p) => p.id !== judgeId);
  const sortedTargets = [...nonJudgePlayers].sort((a, b) => {
    const score = (p: PlayerState) =>
      p.id === defendantId ? 0 : p.id === plaintiffId ? 1 : p.role === 'witness' ? 2 : 3;
    return score(a) - score(b);
  });
  const primaryTwo = sortedTargets.slice(0, 2);
  const extraPlayers = sortedTargets.slice(2);
  const magnetTargets = nonJudgePlayers.filter(isMagnetEligible);
  const floatingCount = magnetTargets.filter((p) => p.magnetSuspended).length;

  const clickedPlayer = preselectedTargetId
    ? nonJudgePlayers.find((p) => p.id === preselectedTargetId) ?? null
    : null;
  const clickedEligibleForMagnet = clickedPlayer ? isMagnetEligible(clickedPlayer) : false;

  return (
    <div
      data-judge-wheel="1"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(10, 8, 6, 0.58)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {clickedPlayer ? (
        /* Free-mouse clicked player wheel: Lie Detector + Bribe + Ceiling Magnet */
        <div className="relative w-[370px] h-[350px] select-none flex items-center justify-center">
          <div
            className="absolute inset-0 rounded-full border-2 shadow-2xl"
            style={{
              background: 'radial-gradient(circle, rgba(34,26,20,0.96) 0%, rgba(16,12,10,0.97) 74%)',
              borderColor: 'rgba(56, 189, 248, 0.52)',
              boxShadow: '0 22px 60px rgba(0,0,0,0.75), inset 0 0 36px rgba(56,189,248,0.12)',
            }}
          />
          <button
            type="button"
            onClick={onClose}
            className="relative z-10 w-[104px] h-[104px] rounded-full border flex flex-col items-center justify-center text-center px-2 cursor-pointer hover:scale-105 transition-transform"
            style={{
              background: 'rgba(22, 16, 14, 0.98)',
              borderColor: 'rgba(217, 179, 108, 0.55)',
            }}
          >
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200/75">
              Target
            </span>
            <span className="text-xs font-extrabold text-white truncate max-w-[88px] mt-0.5">
              {clickedPlayer.name}
            </span>
            <span className="text-[9px] text-amber-100/50 mt-1">
              {ROLE_LABELS[clickedPlayer.role]}
            </span>
          </button>

          {/* Top Left: Lie Detector Test */}
          <button
            type="button"
            onClick={() => {
              onStartLieDetector(clickedPlayer.id);
              onClose();
            }}
            className="absolute top-6 left-4 w-[144px] h-[90px] rounded-2xl border-2 border-sky-400 bg-[#0d2236] hover:bg-[#133350] flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-2xl leading-none">📈</span>
            <span className="text-xs font-extrabold tracking-wide text-white text-center px-2">
              Lie Detector
            </span>
            <span className="text-[10px] text-sky-200/80">TP &amp; Test</span>
          </button>

          {/* Top Right: Bribe (next to Lie Detector) */}
          <button
            type="button"
            onClick={() => {
              onStartBribe(clickedPlayer.id);
              onClose();
            }}
            className="absolute top-6 right-4 w-[144px] h-[90px] rounded-2xl border-2 border-emerald-400 bg-[#0f2e1e] hover:bg-[#16442c] flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-2xl leading-none">💰</span>
            <span className="text-xs font-extrabold tracking-wide text-white text-center px-2">
              Bribe
            </span>
            <span className="text-[10px] text-emerald-200/80">Walk &amp; Collect</span>
          </button>

          {/* Bottom: Ceiling Magnet (Lawyers & Witnesses only) */}
          {clickedEligibleForMagnet ? (
            <button
              type="button"
              onClick={() => {
                onToggleMagnet(clickedPlayer.id);
                onClose();
              }}
              className={`absolute bottom-4 left-1/2 -translate-x-1/2 w-[160px] h-[88px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95 ${
                clickedPlayer.magnetSuspended
                  ? 'border-emerald-400 bg-[#0d3324] hover:bg-[#144b35]'
                  : 'border-fuchsia-400 bg-[#2e103b] hover:bg-[#431757]'
              }`}
            >
              <span className="text-2xl leading-none">🧲</span>
              <span className="text-xs font-extrabold tracking-wide text-white text-center px-2">
                {clickedPlayer.magnetSuspended ? 'Release Magnet' : 'Ceiling Magnet'}
              </span>
              <span className="text-[10px] text-white/75">
                {clickedPlayer.magnetSuspended ? 'Drop back to seat' : 'Float near ceiling!'}
              </span>
            </button>
          ) : (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-xl border border-white/15 bg-black/60 text-[10px] text-amber-100/65 whitespace-nowrap">
              🧲 Magnet: Lawyers &amp; Witnesses only
            </div>
          )}
        </div>
      ) : step === 'actions' ? (
        /* Q Actions Wheel for Judge */
        <div className="relative w-[370px] h-[360px] select-none flex items-center justify-center">
          <div
            className="absolute inset-0 rounded-full border-2 shadow-2xl"
            style={{
              background: 'radial-gradient(circle, rgba(34,26,20,0.96) 0%, rgba(16,12,10,0.97) 74%)',
              borderColor: 'rgba(217, 179, 108, 0.52)',
              boxShadow: '0 22px 60px rgba(0,0,0,0.75), inset 0 0 36px rgba(217,179,108,0.12)',
            }}
          />

          <button
            type="button"
            onClick={onClose}
            className="relative z-10 w-[104px] h-[104px] rounded-full border flex flex-col items-center justify-center cursor-pointer hover:scale-105 transition-transform"
            style={{
              background: 'rgba(22, 16, 14, 0.98)',
              borderColor: 'rgba(217, 179, 108, 0.55)',
            }}
          >
            <span className="text-[11px] font-bold tracking-[0.18em] text-amber-200/90 uppercase">
              Actions
            </span>
            <span className="mt-1 text-[10px] text-amber-100/55">ESC / Q</span>
          </button>

          {/* Top Left: Lie Detector */}
          <button
            type="button"
            disabled={nonJudgePlayers.length === 0}
            onClick={() => setStep('pick_lie')}
            className="absolute top-6 left-4 w-[144px] h-[90px] rounded-2xl border-2 border-sky-400 bg-[#0d2236] hover:bg-[#133350] disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-2xl leading-none">📈</span>
            <span className="text-xs font-extrabold tracking-wide text-white">
              LIE DETECTOR
            </span>
            <span className="text-[10px] text-sky-200/80">Choose suspect</span>
          </button>

          {/* Top Right: Bribe (next to Lie Detector) */}
          <button
            type="button"
            disabled={nonJudgePlayers.length === 0}
            onClick={() => setStep('pick_bribe')}
            className="absolute top-6 right-4 w-[144px] h-[90px] rounded-2xl border-2 border-emerald-400 bg-[#0f2e1e] hover:bg-[#16442c] disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-2xl leading-none">💰</span>
            <span className="text-xs font-extrabold tracking-wide text-white">
              BRIBE
            </span>
            <span className="text-[10px] text-emerald-200/80">Walk &amp; collect</span>
          </button>

          {/* Bottom: Ceiling Magnet */}
          <button
            type="button"
            onClick={() => setStep('pick_magnet')}
            className="absolute bottom-5 left-1/2 -translate-x-1/2 w-[166px] h-[82px] rounded-2xl border-2 border-fuchsia-400 bg-[#2e103b] hover:bg-[#431757] flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-xl leading-none">🧲</span>
            <span className="text-xs font-extrabold tracking-wide text-white">
              CEILING MAGNET
            </span>
            <span className="text-[10px] text-fuchsia-200/85">
              {floatingCount > 0 ? `${floatingCount} floating — release!` : 'Lawyers & Witnesses'}
            </span>
          </button>

          {(lieDetectorActive || bribeActive) && (
            <button
              type="button"
              onClick={() => {
                onReturnBench();
                onClose();
              }}
              className="absolute -bottom-12 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl border border-amber-400/60 bg-[#2a1f16] hover:bg-[#3a2b1f] text-xs font-bold text-amber-100 shadow-lg cursor-pointer whitespace-nowrap transition-transform hover:scale-105"
            >
              Return to Judge Bench
            </button>
          )}
        </div>
      ) : step === 'pick_lie' || step === 'pick_bribe' ? (
        /* Step 2A / 2C: Lie Detector or Bribe Player Picker */
        <div
          className={`w-full max-w-md rounded-2xl border-2 p-6 text-center shadow-2xl space-y-4 select-none ${
            step === 'pick_bribe' ? 'border-emerald-400/55' : 'border-sky-400/55'
          }`}
          style={{
            backgroundColor:
              step === 'pick_bribe' ? 'rgba(14, 26, 20, 0.97)' : 'rgba(18, 22, 28, 0.97)',
          }}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep('actions')}
              className={`text-xs hover:text-white cursor-pointer ${
                step === 'pick_bribe' ? 'text-emerald-300' : 'text-sky-300'
              }`}
            >
              ← Back
            </button>
            <span
              className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                step === 'pick_bribe' ? 'text-emerald-300' : 'text-sky-300'
              }`}
            >
              {step === 'pick_bribe' ? 'Bribe Target' : 'Lie Detector Target'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              ESC
            </button>
          </div>

          <div className="font-display text-2xl font-bold text-white">
            {step === 'pick_bribe' ? '💰 Walk Up & Bribe Who?' : 'Who Takes the Lie Detector?'}
          </div>

          {nonJudgePlayers.length === 0 ? (
            <p className="text-xs text-slate-300 py-3">No other players in the courtroom yet.</p>
          ) : (
            <>
              <div className={`grid gap-3 pt-1 ${primaryTwo.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {primaryTwo.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      if (step === 'pick_bribe') onStartBribe(p.id);
                      else onStartLieDetector(p.id);
                      onClose();
                    }}
                    className={`rounded-xl border-2 text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95 ${
                      step === 'pick_bribe'
                        ? 'bg-[#103824] hover:bg-[#175034] border-emerald-400'
                        : 'bg-[#0e2a45] hover:bg-[#163f66] border-sky-400'
                    }`}
                  >
                    <div className="truncate">{p.name}</div>
                    <div
                      className={`text-[10px] font-normal mt-1 ${
                        step === 'pick_bribe' ? 'text-emerald-200/80' : 'text-sky-200/80'
                      }`}
                    >
                      {ROLE_LABELS[p.role]}
                    </div>
                  </button>
                ))}
              </div>

              {extraPlayers.length > 0 && (
                <div className="pt-2 border-t border-white/10">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-2">
                    Other Players in Court
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    {extraPlayers.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (step === 'pick_bribe') onStartBribe(p.id);
                          else onStartLieDetector(p.id);
                          onClose();
                        }}
                        className={`rounded-lg bg-white/8 border border-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer ${
                          step === 'pick_bribe' ? 'hover:bg-emerald-500/25' : 'hover:bg-sky-500/25'
                        }`}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        /* Step 2B: Ceiling Magnet Picker (Lawyers & Witnesses only) */
        <div
          className="w-full max-w-md rounded-2xl border-2 border-fuchsia-400/55 p-6 text-center shadow-2xl space-y-4 select-none"
          style={{ backgroundColor: 'rgba(24, 15, 30, 0.97)' }}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep('actions')}
              className="text-xs text-fuchsia-300 hover:text-white cursor-pointer"
            >
              ← Back
            </button>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-fuchsia-300">
              Ceiling Magnet
            </span>
            <button
              type="button"
              onClick={onClose}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              ESC
            </button>
          </div>

          <div className="font-display text-2xl font-bold text-white">
            🧲 Float Lawyer or Witness
          </div>

          {magnetTargets.length === 0 ? (
            <p className="text-xs text-fuchsia-100/75 py-3">
              No Lawyers or Witnesses in court right now (works on Lawyers &amp; Witnesses only).
            </p>
          ) : (
            <div className={`grid gap-3 pt-1 ${magnetTargets.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {magnetTargets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onToggleMagnet(p.id);
                    onClose();
                  }}
                  className={`rounded-xl border-2 text-white font-extrabold text-sm py-3.5 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95 ${
                    p.magnetSuspended
                      ? 'bg-[#0e3627] hover:bg-[#154e39] border-emerald-400'
                      : 'bg-[#351346] hover:bg-[#4c1c63] border-fuchsia-400'
                  }`}
                >
                  <div className="truncate">{p.name}</div>
                  <div className="text-[10px] font-normal text-white/80 mt-0.5">
                    {ROLE_LABELS[p.role]} · {p.magnetSuspended ? 'Click to Release!' : 'Zap to Ceiling'}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
