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
  onStartLieDetector: (targetId: string) => void;
  onReturnBench: () => void;
  onClose: () => void;
}

export const JudgeActionsWheel: React.FC<JudgeActionsWheelProps> = ({
  open,
  preselectedTargetId,
  players,
  judgeId,
  plaintiffId,
  defendantId,
  lieDetectorActive,
  onStartLieDetector,
  onReturnBench,
  onClose,
}) => {
  const [step, setStep] = useState<'actions' | 'pick_player'>('actions');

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
  // Prioritize Plaintiff & Defendant first so the 2 main player option buttons are the trial leads
  const sortedTargets = [...nonJudgePlayers].sort((a, b) => {
    const score = (p: PlayerState) =>
      p.id === defendantId ? 0 : p.id === plaintiffId ? 1 : p.role === 'witness' ? 2 : 3;
    return score(a) - score(b);
  });
  const primaryTwo = sortedTargets.slice(0, 2);
  const extraPlayers = sortedTargets.slice(2);
  const clickedPlayer = preselectedTargetId
    ? nonJudgePlayers.find((p) => p.id === preselectedTargetId) ?? null
    : null;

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
        /* Target-clicked wheel (Judge unlocked mouse & clicked directly on a player in 3D) */
        <div className="relative w-[320px] h-[320px] select-none flex items-center justify-center">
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
            <span className="text-[9px] text-amber-100/50 mt-1">ESC Close</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onStartLieDetector(clickedPlayer.id);
              onClose();
            }}
            className="absolute top-4 left-1/2 -translate-x-1/2 w-[132px] h-[94px] rounded-2xl border-2 border-sky-400 bg-[#0d2236] hover:bg-[#133350] flex flex-col items-center justify-center gap-1 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-2xl leading-none">📈</span>
            <span className="text-xs font-extrabold tracking-wide text-white text-center px-2">
              Lie Detector Test
            </span>
            <span className="text-[10px] text-sky-200/80">TP &amp; Test</span>
          </button>
        </div>
      ) : step === 'actions' ? (
        /* Q Actions Wheel for Judge */
        <div className="relative w-[340px] h-[340px] select-none flex items-center justify-center">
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

          <button
            type="button"
            disabled={nonJudgePlayers.length === 0}
            onClick={() => setStep('pick_player')}
            className="absolute top-4 left-1/2 -translate-x-1/2 w-[142px] h-[96px] rounded-2xl border-2 border-sky-400 bg-[#0d2236] hover:bg-[#133350] disabled:opacity-40 flex flex-col items-center justify-center gap-1 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-2xl leading-none">📈</span>
            <span className="text-xs font-extrabold tracking-wide text-white">
              LIE DETECTOR
            </span>
            <span className="text-[10px] text-sky-200/80">Choose suspect</span>
          </button>

          {lieDetectorActive && (
            <button
              type="button"
              onClick={() => {
                onReturnBench();
                onClose();
              }}
              className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2.5 rounded-xl border border-amber-400/60 bg-[#2a1f16] hover:bg-[#3a2b1f] text-xs font-bold text-amber-100 shadow-lg cursor-pointer transition-transform hover:scale-105"
            >
              Return to Judge Bench
            </button>
          )}
        </div>
      ) : (
        /* Step 2 after choosing LIE DETECTOR: 2 player option buttons with in-game names */
        <div
          className="w-full max-w-md rounded-2xl border-2 border-sky-400/55 p-6 text-center shadow-2xl space-y-4 select-none"
          style={{ backgroundColor: 'rgba(18, 22, 28, 0.97)' }}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep('actions')}
              className="text-xs text-sky-300 hover:text-white cursor-pointer"
            >
              ← Back
            </button>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">
              Lie Detector Target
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
            Who Takes the Lie Detector?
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
                      onStartLieDetector(p.id);
                      onClose();
                    }}
                    className="rounded-xl bg-[#0e2a45] hover:bg-[#163f66] border-2 border-sky-400 text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
                  >
                    <div className="truncate">{p.name}</div>
                    <div className="text-[10px] font-normal text-sky-200/80 mt-1">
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
                          onStartLieDetector(p.id);
                          onClose();
                        }}
                        className="rounded-lg bg-white/8 hover:bg-sky-500/25 border border-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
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
      )}
    </div>
  );
};
