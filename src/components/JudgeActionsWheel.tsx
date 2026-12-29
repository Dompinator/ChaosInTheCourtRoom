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
  boomboxActive: boolean;
  smokeBombActive: boolean;
  concertActive: boolean;
  onStartLieDetector: (targetId: string) => void;
  onStartBribe: (targetId: string) => void;
  onToggleMagnet: (targetId: string) => void;
  onToggleBoombox: () => void;
  onFartPlayer: (targetId: string) => void;
  onSmokeBomb: () => void;
  onStartConcert: () => void;
  onEndConcert: () => void;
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
  boomboxActive,
  smokeBombActive,
  concertActive,
  onStartLieDetector,
  onStartBribe,
  onToggleMagnet,
  onToggleBoombox,
  onFartPlayer,
  onSmokeBomb,
  onStartConcert,
  onEndConcert,
  onReturnBench,
  onClose,
}) => {
  const [step, setStep] = useState<'actions' | 'pick_lie' | 'pick_bribe' | 'pick_magnet' | 'pick_fart'>('actions');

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
        /* Free-mouse clicked player wheel */
        <div className="relative w-[min(460px,96vw)] h-[440px] select-none flex items-center justify-center">
          <div
            className="absolute inset-0 rounded-full border-2 shadow-2xl"
            style={{
              background: 'radial-gradient(circle, rgba(34,26,20,0.96) 0%, rgba(16,12,10,0.97) 74%)',
              borderColor: 'rgba(56, 189, 248, 0.52)',
              boxShadow: '0 22px 60px rgba(0,0,0,0.75), inset 0 0 36px rgba(56,189,248,0.12)',
            }}
          />
          {concertActive ? (
            <button
              type="button"
              onClick={() => {
                onEndConcert();
                onClose();
              }}
              className="relative z-10 w-[108px] h-[108px] sm:w-[118px] sm:h-[118px] rounded-full border-2 border-amber-300 flex flex-col items-center justify-center text-center px-2 cursor-pointer hover:scale-105 active:scale-95 transition-transform shadow-2xl"
              style={{
                background: 'linear-gradient(180deg, rgba(180, 108, 22, 0.96), rgba(114, 58, 12, 0.98))',
              }}
            >
              <span className="text-lg leading-none">🏛️</span>
              <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wide text-white uppercase leading-tight mt-1">
                Return to Courtroom
              </span>
              <span className="text-[9px] text-amber-100/80 mt-0.5">End Concert</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="relative z-10 w-[86px] h-[86px] sm:w-[98px] sm:h-[98px] rounded-full border flex flex-col items-center justify-center text-center px-2 cursor-pointer hover:scale-105 transition-transform"
              style={{
                background: 'rgba(22, 16, 14, 0.98)',
                borderColor: 'rgba(217, 179, 108, 0.55)',
              }}
            >
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200/75">
                Target
              </span>
              <span className="text-xs font-extrabold text-white truncate max-w-[80px] mt-0.5">
                {clickedPlayer.name}
              </span>
              <span className="text-[9px] text-amber-100/50 mt-1">
                {ROLE_LABELS[clickedPlayer.role]}
              </span>
            </button>
          )}

          {/* Top Center: Concert Arena */}
          <button
            type="button"
            onClick={() => {
              if (concertActive) onEndConcert();
              else onStartConcert();
              onClose();
            }}
            className={`absolute top-1.5 left-1/2 -translate-x-1/2 w-[158px] sm:w-[176px] h-[60px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95 ${
              concertActive
                ? 'border-amber-300 bg-[#3d2508] hover:bg-[#52320b]'
                : 'border-cyan-400 bg-[#0b273a] hover:bg-[#103854]'
            }`}
          >
            <span className="text-sm leading-none">{concertActive ? '🏛️' : '🎤'}</span>
            <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wide text-white text-center px-2">
              {concertActive ? 'RETURN TO COURT' : 'CONCERT ARENA'}
            </span>
          </button>

          {/* Top Left: Lie Detector Test */}
          <button
            type="button"
            onClick={() => {
              onStartLieDetector(clickedPlayer.id);
              onClose();
            }}
            className="absolute top-[74px] left-2 sm:left-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 border-sky-400 bg-[#0d2236] hover:bg-[#133350] flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">📈</span>
            <span className="text-xs font-extrabold tracking-wide text-white text-center px-2">
              Lie Detector
            </span>
            <span className="text-[10px] text-sky-200/80">TP &amp; Test</span>
          </button>

          {/* Top Right: Bribe */}
          <button
            type="button"
            onClick={() => {
              onStartBribe(clickedPlayer.id);
              onClose();
            }}
            className="absolute top-[74px] right-2 sm:right-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 border-emerald-400 bg-[#0f2e1e] hover:bg-[#16442c] flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">💰</span>
            <span className="text-xs font-extrabold tracking-wide text-white text-center px-2">
              Bribe
            </span>
            <span className="text-[10px] text-emerald-200/80">Walk &amp; Collect</span>
          </button>

          {/* Mid Left: BoomBoxBlast */}
          <button
            type="button"
            onClick={() => {
              onToggleBoombox();
              onClose();
            }}
            className={`absolute top-[184px] left-1 sm:left-2 w-[102px] sm:w-[132px] h-[74px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95 ${
              boomboxActive
                ? 'border-rose-400 bg-[#421220] hover:bg-[#59182b]'
                : 'border-orange-400 bg-[#361b0b] hover:bg-[#4d2710]'
            }`}
          >
            <span className="text-lg leading-none">📻</span>
            <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wide text-white text-center px-1">
              {boomboxActive ? 'Stop BoomBox' : 'BoomBoxBlast'}
            </span>
            <span className="text-[9px] text-orange-200/80">
              {boomboxActive ? 'Turn off' : 'Bass shake!'}
            </span>
          </button>

          {/* Mid Right: Huge Fart */}
          <button
            type="button"
            onClick={() => {
              onFartPlayer(clickedPlayer.id);
              onClose();
            }}
            className="absolute top-[184px] right-1 sm:right-2 w-[102px] sm:w-[132px] h-[74px] rounded-2xl border-2 border-lime-400 bg-[#1c2e0a] hover:bg-[#2a450f] flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">💨</span>
            <span className="text-[11px] sm:text-xs font-extrabold tracking-wide text-white text-center px-1">
              Huge Fart
            </span>
            <span className="text-[9px] text-lime-200/80">Shake hall!</span>
          </button>

          {/* Bottom Left: Ceiling Magnet (Lawyers & Witnesses only) */}
          {clickedEligibleForMagnet ? (
            <button
              type="button"
              onClick={() => {
                onToggleMagnet(clickedPlayer.id);
                onClose();
              }}
              className={`absolute bottom-5 left-2 sm:left-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95 ${
                clickedPlayer.magnetSuspended
                  ? 'border-emerald-400 bg-[#0d3324] hover:bg-[#144b35]'
                  : 'border-fuchsia-400 bg-[#2e103b] hover:bg-[#431757]'
              }`}
            >
              <span className="text-lg leading-none">🧲</span>
              <span className="text-[11px] font-extrabold tracking-wide text-white text-center px-1">
                {clickedPlayer.magnetSuspended ? 'Release Magnet' : 'Ceiling Magnet'}
              </span>
              <span className="text-[9px] text-white/75">
                {clickedPlayer.magnetSuspended ? 'Drop to seat' : 'Float up!'}
              </span>
            </button>
          ) : (
            <div className="absolute bottom-5 left-2 sm:left-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border border-white/15 bg-black/55 flex flex-col items-center justify-center text-center px-2">
              <span className="text-base leading-none opacity-60">🧲</span>
              <span className="text-[9px] text-amber-100/60 mt-1 leading-tight">
                Lawyers &amp; Witnesses only
              </span>
            </div>
          )}

          {/* Bottom Right: Smoke Bomb */}
          <button
            type="button"
            disabled={smokeBombActive}
            onClick={() => {
              onSmokeBomb();
              onClose();
            }}
            className="absolute bottom-5 right-2 sm:right-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 border-purple-400 bg-[#290f3f] hover:bg-[#3b165b] disabled:opacity-50 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">💣</span>
            <span className="text-[11px] font-extrabold tracking-wide text-white text-center px-1">
              Smoke Bomb
            </span>
            <span className="text-[9px] text-purple-200/85">
              {smokeBombActive ? 'Tripping...' : 'Weird 1m trip!'}
            </span>
          </button>
        </div>
      ) : step === 'actions' ? (
        /* Q Actions Wheel for Judge */
        <div className="relative w-[min(460px,96vw)] h-[440px] select-none flex items-center justify-center">
          <div
            className="absolute inset-0 rounded-full border-2 shadow-2xl"
            style={{
              background: 'radial-gradient(circle, rgba(34,26,20,0.96) 0%, rgba(16,12,10,0.97) 74%)',
              borderColor: concertActive ? 'rgba(56, 189, 248, 0.58)' : 'rgba(217, 179, 108, 0.52)',
              boxShadow: '0 22px 60px rgba(0,0,0,0.75), inset 0 0 36px rgba(217,179,108,0.12)',
            }}
          />

          {/* Center Circle: Return to Courtroom when Concert Arena is active, else Actions */}
          {concertActive ? (
            <button
              type="button"
              onClick={() => {
                onEndConcert();
                onClose();
              }}
              className="relative z-10 w-[112px] h-[112px] sm:w-[122px] sm:h-[122px] rounded-full border-2 border-amber-300 flex flex-col items-center justify-center text-center px-2 cursor-pointer hover:scale-105 active:scale-95 transition-transform shadow-2xl"
              style={{
                background: 'linear-gradient(180deg, rgba(180, 108, 22, 0.96), rgba(114, 58, 12, 0.98))',
              }}
            >
              <span className="text-lg leading-none">🏛️</span>
              <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wide text-white uppercase leading-tight mt-1">
                Return to Courtroom
              </span>
              <span className="text-[9px] text-amber-100/80 mt-0.5">All back normal</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="relative z-10 w-[86px] h-[86px] sm:w-[98px] sm:h-[98px] rounded-full border flex flex-col items-center justify-center cursor-pointer hover:scale-105 transition-transform"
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
          )}

          {/* Top Center: Concert Arena */}
          <button
            type="button"
            onClick={() => {
              if (concertActive) onEndConcert();
              else onStartConcert();
              onClose();
            }}
            className={`absolute top-1.5 left-1/2 -translate-x-1/2 w-[158px] sm:w-[176px] h-[60px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95 ${
              concertActive
                ? 'border-amber-300 bg-[#3d2508] hover:bg-[#52320b]'
                : 'border-cyan-400 bg-[#0b273a] hover:bg-[#103854]'
            }`}
          >
            <span className="text-sm leading-none">{concertActive ? '🏛️' : '🎤'}</span>
            <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wide text-white text-center px-2">
              {concertActive ? 'RETURN TO COURT' : 'CONCERT ARENA'}
            </span>
          </button>

          {/* Top Left: Lie Detector */}
          <button
            type="button"
            disabled={nonJudgePlayers.length === 0 || concertActive}
            onClick={() => setStep('pick_lie')}
            className="absolute top-[74px] left-2 sm:left-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 border-sky-400 bg-[#0d2236] hover:bg-[#133350] disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">📈</span>
            <span className="text-[11px] sm:text-xs font-extrabold tracking-wide text-white">
              LIE DETECTOR
            </span>
            <span className="text-[10px] text-sky-200/80">Choose suspect</span>
          </button>

          {/* Top Right: Bribe */}
          <button
            type="button"
            disabled={nonJudgePlayers.length === 0 || concertActive}
            onClick={() => setStep('pick_bribe')}
            className="absolute top-[74px] right-2 sm:right-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 border-emerald-400 bg-[#0f2e1e] hover:bg-[#16442c] disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">💰</span>
            <span className="text-xs font-extrabold tracking-wide text-white">
              BRIBE
            </span>
            <span className="text-[10px] text-emerald-200/80">Walk &amp; collect</span>
          </button>

          {/* Mid Left: BoomBoxBlast */}
          <button
            type="button"
            disabled={concertActive}
            onClick={() => {
              onToggleBoombox();
              onClose();
            }}
            className={`absolute top-[184px] left-1 sm:left-2 w-[102px] sm:w-[132px] h-[74px] rounded-2xl border-2 disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95 ${
              boomboxActive
                ? 'border-rose-400 bg-[#421220] hover:bg-[#59182b]'
                : 'border-orange-400 bg-[#361b0b] hover:bg-[#4d2710]'
            }`}
          >
            <span className="text-lg leading-none">📻</span>
            <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wide text-white text-center px-1">
              {boomboxActive ? 'STOP BOOMBOX' : 'BOOMBOX BLAST'}
            </span>
            <span className="text-[9px] text-orange-200/80">
              {boomboxActive ? 'Turn off' : 'Shake to beat!'}
            </span>
          </button>

          {/* Mid Right: Huge Fart */}
          <button
            type="button"
            disabled={nonJudgePlayers.length === 0}
            onClick={() => setStep('pick_fart')}
            className="absolute top-[184px] right-1 sm:right-2 w-[102px] sm:w-[132px] h-[74px] rounded-2xl border-2 border-lime-400 bg-[#1c2e0a] hover:bg-[#2a450f] disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">💨</span>
            <span className="text-[11px] sm:text-xs font-extrabold tracking-wide text-white">
              HUGE FART
            </span>
            <span className="text-[9px] text-lime-200/80">Select player!</span>
          </button>

          {/* Bottom Left: Ceiling Magnet */}
          <button
            type="button"
            disabled={concertActive}
            onClick={() => setStep('pick_magnet')}
            className="absolute bottom-5 left-2 sm:left-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 border-fuchsia-400 bg-[#2e103b] hover:bg-[#431757] disabled:opacity-40 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">🧲</span>
            <span className="text-[11px] font-extrabold tracking-wide text-white text-center px-1">
              CEILING MAGNET
            </span>
            <span className="text-[9px] text-fuchsia-200/85">
              {floatingCount > 0 ? `${floatingCount} floating!` : 'Lawyers & Wit.'}
            </span>
          </button>

          {/* Bottom Right: Smoke Bomb */}
          <button
            type="button"
            disabled={smokeBombActive}
            onClick={() => {
              onSmokeBomb();
              onClose();
            }}
            className="absolute bottom-5 right-2 sm:right-4 w-[116px] sm:w-[136px] h-[72px] rounded-2xl border-2 border-purple-400 bg-[#290f3f] hover:bg-[#3b165b] disabled:opacity-50 flex flex-col items-center justify-center gap-0.5 shadow-xl cursor-pointer transition-transform hover:scale-105 active:scale-95"
          >
            <span className="text-lg leading-none">💣</span>
            <span className="text-[11px] font-extrabold tracking-wide text-white text-center px-1">
              SMOKE BOMB
            </span>
            <span className="text-[9px] text-purple-200/85">
              {smokeBombActive ? 'Active 1m trip' : 'Gremlin trip!'}
            </span>
          </button>

          {(lieDetectorActive || bribeActive) && !concertActive && (
            <button
              type="button"
              onClick={() => {
                onReturnBench();
                onClose();
              }}
              className="absolute -bottom-11 left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl border border-amber-400/60 bg-[#2a1f16] hover:bg-[#3a2b1f] text-xs font-bold text-amber-100 shadow-lg cursor-pointer whitespace-nowrap transition-transform hover:scale-105"
            >
              Return to Judge Bench
            </button>
          )}
        </div>
      ) : step === 'pick_lie' || step === 'pick_bribe' || step === 'pick_fart' ? (
        /* Player Picker for Lie Detector / Bribe / Huge Fart */
        <div
          className={`w-full max-w-md rounded-2xl border-2 p-6 text-center shadow-2xl space-y-4 select-none ${
            step === 'pick_bribe'
              ? 'border-emerald-400/55'
              : step === 'pick_fart'
              ? 'border-lime-400/55'
              : 'border-sky-400/55'
          }`}
          style={{
            backgroundColor:
              step === 'pick_bribe'
                ? 'rgba(14, 26, 20, 0.97)'
                : step === 'pick_fart'
                ? 'rgba(20, 28, 12, 0.97)'
                : 'rgba(18, 22, 28, 0.97)',
          }}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep('actions')}
              className={`text-xs hover:text-white cursor-pointer ${
                step === 'pick_bribe'
                  ? 'text-emerald-300'
                  : step === 'pick_fart'
                  ? 'text-lime-300'
                  : 'text-sky-300'
              }`}
            >
              ← Back
            </button>
            <span
              className={`text-[11px] font-bold uppercase tracking-[0.18em] ${
                step === 'pick_bribe'
                  ? 'text-emerald-300'
                  : step === 'pick_fart'
                  ? 'text-lime-300'
                  : 'text-sky-300'
              }`}
            >
              {step === 'pick_bribe'
                ? 'Bribe Target'
                : step === 'pick_fart'
                ? 'Huge Fart Target'
                : 'Lie Detector Target'}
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
            {step === 'pick_bribe'
              ? '💰 Walk Up & Bribe Who?'
              : step === 'pick_fart'
              ? '💨 Who Rips a Huge Fart?'
              : 'Who Takes the Lie Detector?'}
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
                      else if (step === 'pick_fart') onFartPlayer(p.id);
                      else onStartLieDetector(p.id);
                      onClose();
                    }}
                    className={`rounded-xl border-2 text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95 ${
                      step === 'pick_bribe'
                        ? 'bg-[#103824] hover:bg-[#175034] border-emerald-400'
                        : step === 'pick_fart'
                        ? 'bg-[#253b10] hover:bg-[#355616] border-lime-400'
                        : 'bg-[#0e2a45] hover:bg-[#163f66] border-sky-400'
                    }`}
                  >
                    <div className="truncate">{p.name}</div>
                    <div
                      className={`text-[10px] font-normal mt-1 ${
                        step === 'pick_bribe'
                          ? 'text-emerald-200/80'
                          : step === 'pick_fart'
                          ? 'text-lime-200/80'
                          : 'text-sky-200/80'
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
                          else if (step === 'pick_fart') onFartPlayer(p.id);
                          else onStartLieDetector(p.id);
                          onClose();
                        }}
                        className={`rounded-lg bg-white/8 border border-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer ${
                          step === 'pick_bribe'
                            ? 'hover:bg-emerald-500/25'
                            : step === 'pick_fart'
                            ? 'hover:bg-lime-500/25'
                            : 'hover:bg-sky-500/25'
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
