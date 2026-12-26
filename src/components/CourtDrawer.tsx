import React, { useState } from 'react';
import {
  Check,
  Gavel,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import {
  ACCUSATION_PRESETS,
  ROLE_COLORS,
  ROLE_LABELS,
  type ClientMessage,
  type CourtRole,
  type EvidencePropKind,
  type RoomSnapshot,
  type WitnessSide,
} from '../game/types';
import type { VoiceMode } from '../game/voiceChat';

export type DrawerTab = 'lawsuit' | 'evidence' | 'roles' | 'players' | 'settings';

interface CourtDrawerProps {
  open: boolean;
  tab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  onClose: () => void;
  snapshot: RoomSnapshot;
  localPlayerId: string;
  send: (msg: ClientMessage) => void;
  voiceMode: VoiceMode;
  onVoiceModeChange: (m: VoiceMode) => void;
  voiceVolume: number;
  onVoiceVolumeChange: (v: number) => void;
  sfxVolume: number;
  onSfxVolumeChange: (v: number) => void;
  cameraMode: 'third' | 'first';
  onCameraModeChange: (mode: 'third' | 'first') => void;
  bloodEnabled: boolean;
  onBloodEnabledChange: (enabled: boolean) => void;
  micError: string | null;
}

const EVIDENCE_PROPS: Array<{ kind: EvidencePropKind; label: string }> = [
  { kind: 'sandwich', label: 'Sandwich' },
  { kind: 'folder', label: 'Dossier' },
  { kind: 'briefcase', label: 'Briefcase' },
  { kind: 'mug', label: 'Coffee Mug' },
  { kind: 'book', label: 'Law Book' },
  { kind: 'stamp', label: 'Rubber Stamp' },
  { kind: 'shoe', label: 'Loose Shoe' },
  { kind: 'pitcher', label: 'Water Pitcher' },
];

export const CourtDrawer: React.FC<CourtDrawerProps> = ({
  open,
  tab,
  onTabChange,
  onClose,
  snapshot,
  localPlayerId,
  send,
  voiceMode,
  onVoiceModeChange,
  voiceVolume,
  onVoiceVolumeChange,
  sfxVolume,
  onSfxVolumeChange,
  cameraMode,
  onCameraModeChange,
  bloodEnabled,
  onBloodEnabledChange,
  micError,
}) => {
  const local = snapshot.players.find((p) => p.id === localPlayerId);
  const isJudge = local?.id === snapshot.judgeId;

  const [defendantId, setDefendantId] = useState('');
  const [accusation, setAccusation] = useState('');
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evProp, setEvProp] = useState<EvidencePropKind>('sandwich');
  const [testimonyText, setTestimonyText] = useState('');
  const [witnessSide, setWitnessSide] = useState<WitnessSide>(local?.witnessSide ?? 'neutral');
  const [speechText, setSpeechText] = useState('');
  const hasEnoughPlayers = snapshot.players.length >= 3;

  if (!open) return null;

  const isHost = local?.id === snapshot.hostId;
  const isSuer = local?.id === snapshot.suerId;
  const suerName = snapshot.players.find((p) => p.id === snapshot.suerId)?.name ?? 'the Suer';
  const potentialDefendants = snapshot.players.filter((p) => p.id !== localPlayerId);
  const selectedDef =
    defendantId && potentialDefendants.some((p) => p.id === defendantId)
      ? defendantId
      : potentialDefendants[0]?.id ?? '';

  const tabs: Array<{ id: DrawerTab; label: string }> = [
    { id: 'lawsuit', label: 'Lawsuit' },
    { id: 'evidence', label: 'Evidence' },
    { id: 'roles', label: 'Roles' },
    { id: 'players', label: 'Players' },
    { id: 'settings', label: 'Settings' },
  ];

  const handleFileLawsuit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasEnoughPlayers || !snapshot.lobbyStarted || !isSuer || snapshot.activeLawsuit) return;
    if (!selectedDef || !accusation.trim()) return;
    send({ type: 'lawsuit:file', defendantId: selectedDef, accusation: accusation.trim() });
    setAccusation('');
  };

  const handleSubmitEvidence = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    send({
      type: 'evidence:submit',
      title: evTitle.trim(),
      description: evDesc.trim(),
      propKind: evProp,
    });
    setEvTitle('');
    setEvDesc('');
  };

  const handleSendSpeech = (e: React.FormEvent) => {
    e.preventDefault();
    if (!speechText.trim()) return;
    send({ type: 'player:speech', text: speechText.trim() });
    setSpeechText('');
  };

  const handleTestify = (e: React.FormEvent) => {
    e.preventDefault();
    if (!testimonyText.trim()) return;
    send({ type: 'witness:testify', text: testimonyText.trim(), side: witnessSide });
    setTestimonyText('');
  };

  return (
    <aside
      className="fixed top-16 right-4 bottom-24 z-30 w-[min(390px,calc(100vw-2rem))] rounded-xl border border-[#e6d6bc]/18 shadow-2xl flex flex-col overflow-hidden"
      style={{ backgroundColor: 'rgba(20, 15, 12, 0.94)' }}
    >
      {/* Header & tabs */}
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2 border-b border-[#e6d6bc]/12">
        <h2 className="font-display text-lg font-semibold text-[#f5efe4]">Court Docket</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="p-1.5 rounded-lg text-[#b5a898] hover:text-[#f5efe4] hover:bg-white/5 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-5 gap-1 px-3 py-2 border-b border-[#e6d6bc]/12 bg-[#140f0c]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTabChange(t.id)}
            className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? 'bg-[#d4a24c] text-[#17110c]'
                : 'text-[#bfb19c] hover:text-[#f5efe4]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto court-scroll p-4 space-y-5 text-sm">
        {/* === LAWSUIT TAB === */}
        {tab === 'lawsuit' && (
          <>
            {snapshot.activeLawsuit ? (
              <div className="pb-4 border-b border-[#e6d6bc]/12 space-y-3">
                <div className="text-xs text-[#cbbca6] font-mono-tabular">
                  Case #{snapshot.activeLawsuit.caseNumber} · Active
                </div>
                <div className="font-display text-base text-[#f5efe4] leading-snug">
                  {snapshot.activeLawsuit.plaintiffName}{' '}
                  <span className="text-[#b5a898] font-sans text-xs">vs</span>{' '}
                  {snapshot.activeLawsuit.defendantName}
                </div>
                <p className="text-xs text-[#d9cebe] leading-relaxed">
                  “{snapshot.activeLawsuit.accusation}”
                </p>

                {isJudge && (
                  <div className="pt-2 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!hasEnoughPlayers || !snapshot.lobbyStarted}
                        onClick={() => send({ type: 'judge:verdict', verdict: 'guilty' })}
                        className="rounded-lg bg-[#962121] hover:bg-[#b52828] disabled:opacity-40 text-[#fff6f0] font-semibold text-xs py-2.5 px-3 transition-colors cursor-pointer"
                      >
                        Declare Guilty
                      </button>
                      <button
                        type="button"
                        disabled={!hasEnoughPlayers || !snapshot.lobbyStarted}
                        onClick={() => send({ type: 'judge:verdict', verdict: 'not_guilty' })}
                        className="rounded-lg bg-[#2d6245] hover:bg-[#387956] disabled:opacity-40 text-[#f4faf6] font-semibold text-xs py-2.5 px-3 transition-colors cursor-pointer"
                      >
                        Not Guilty
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => send({ type: 'lawsuit:close' })}
                      className="w-full rounded-lg border border-[#e6d6bc]/18 hover:bg-white/5 text-[#cbbca6] text-xs py-1.5 transition-colors cursor-pointer"
                    >
                      Dismiss case
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#b5a898] pb-3 border-b border-[#e6d6bc]/12">
                No active trial right now. File a lawsuit below whenever someone looks guilty.
              </p>
            )}

            {/* Pending Objections for Judge */}
            {snapshot.objections.filter((o) => o.status === 'pending').length > 0 && (
              <div className="pb-4 border-b border-[#e6d6bc]/12 space-y-2">
                <div className="text-xs font-semibold text-[#e28c7d]">Pending objections</div>
                {snapshot.objections
                  .filter((o) => o.status === 'pending')
                  .slice(0, 4)
                  .map((obj) => (
                    <div
                      key={obj.id}
                      className="rounded-lg bg-[#140f0c] border border-[#e6d6bc]/10 p-2.5 space-y-2"
                    >
                      <div className="text-xs text-[#f5efe4]">
                        <span className="font-semibold">{obj.playerName}:</span> “{obj.reason}”
                      </div>
                      {isJudge && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              send({ type: 'objection:rule', objectionId: obj.id, status: 'sustained' })
                            }
                            className="flex-1 rounded bg-[#2d6245] hover:bg-[#387956] text-xs text-white py-1 cursor-pointer"
                          >
                            Sustain
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              send({ type: 'objection:rule', objectionId: obj.id, status: 'overruled' })
                            }
                            className="flex-1 rounded bg-[#7f2828] hover:bg-[#9c3232] text-xs text-white py-1 cursor-pointer"
                          >
                            Overrule
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            )}

            {/* File a new lawsuit */}
            <form onSubmit={handleFileLawsuit} className="space-y-3">
              <div className="text-xs font-semibold text-[#f5efe4]">Lawsuit</div>
              {!snapshot.lobbyStarted ? (
                <div className="space-y-2">
                  <p className="text-xs text-[#cbbca6]">
                    {hasEnoughPlayers
                      ? isHost
                        ? 'Enough players are here. Start the court when ready!'
                        : 'Waiting for the host to start the court.'
                      : `Need at least 3 players in court to start (${snapshot.players.length}/3). Share room code ${snapshot.roomCode}.`}
                  </p>
                  {isHost && (
                    <button
                      type="button"
                      disabled={!hasEnoughPlayers}
                      onClick={() => send({ type: 'lobby:start' })}
                      className="w-full rounded-lg bg-[#d4a24c] hover:bg-[#e1b35f] disabled:opacity-40 text-[#16100b] font-semibold text-xs py-2 cursor-pointer"
                    >
                      Start Court
                    </button>
                  )}
                </div>
              ) : snapshot.activeLawsuit ? (
                <p className="text-xs text-[#a99b88]">
                  Finish the current trial before choosing the next lawsuit.
                </p>
              ) : !isSuer ? (
                <p className="text-xs text-[#cbbca6]">
                  Waiting for <span className="text-[#d4a24c] font-semibold">{suerName}</span> to
                  choose who to sue and write the accusation.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] text-[#cbbca6] mb-1">Sue player</label>
                    <select
                      value={selectedDef}
                      onChange={(e) => setDefendantId(e.target.value)}
                      className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] focus:outline-none focus:border-[#d4a24c]"
                    >
                      {potentialDefendants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({ROLE_LABELS[p.role]})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#cbbca6] mb-1">Accusation</label>
                    <textarea
                      rows={2}
                      maxLength={200}
                      value={accusation}
                      onChange={(e) => setAccusation(e.target.value)}
                      placeholder="Write a ridiculous or serious accusation…"
                      className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] placeholder-[#7d7061] focus:outline-none focus:border-[#d4a24c] resize-none"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {ACCUSATION_PRESETS.slice(0, 4).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAccusation(preset)}
                          className="text-[11px] text-[#cbbca6] hover:text-[#f5efe4] border border-[#e6d6bc]/15 rounded px-2 py-0.5 cursor-pointer"
                        >
                          {preset.slice(0, 26)}…
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={!accusation.trim()}
                    className="w-full rounded-lg bg-[#d4a24c] hover:bg-[#e1b35f] disabled:opacity-40 text-[#16100b] font-semibold text-xs py-2 cursor-pointer"
                  >
                    File lawsuit
                  </button>
                </>
              )}
            </form>

            {/* Speech bubble */}
            <div className="pt-4 border-t border-[#e6d6bc]/12 space-y-2.5">
              <div className="text-xs font-semibold text-[#f5efe4]">Speak in court</div>
              <form onSubmit={handleSendSpeech} className="flex gap-2">
                <input
                  type="text"
                  maxLength={180}
                  value={speechText}
                  onChange={(e) => setSpeechText(e.target.value)}
                  placeholder="Optional text bubble…"
                  className="flex-1 rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-1.5 text-xs text-[#f5efe4] placeholder-[#7d7061] focus:outline-none focus:border-[#d4a24c]"
                />
                <button
                  type="submit"
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/15 text-[#f5efe4] cursor-pointer"
                  aria-label="Send speech"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            {/* Recent Verdicts & Queued cases */}
            {snapshot.lawsuitQueue.length > 0 && (
              <div className="pt-4 border-t border-[#e6d6bc]/12 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#cbbca6]">
                    Up next ({snapshot.lawsuitQueue.length})
                  </span>
                  {isJudge && !snapshot.activeLawsuit && (
                    <button
                      type="button"
                      onClick={() => send({ type: 'lawsuit:activateNext' })}
                      className="text-xs text-[#d4a24c] hover:underline cursor-pointer"
                    >
                      Call next
                    </button>
                  )}
                </div>
                {snapshot.lawsuitQueue.map((q) => (
                  <div key={q.id} className="text-xs text-[#b5a898]">
                    #{q.caseNumber} · {q.plaintiffName} vs {q.defendantName}
                  </div>
                ))}
              </div>
            )}

            {snapshot.pastVerdicts.length > 0 && (
              <div className="pt-4 border-t border-[#e6d6bc]/12 space-y-1.5">
                <div className="text-xs font-semibold text-[#cbbca6]">Verdict history</div>
                {snapshot.pastVerdicts.slice(0, 6).map((v) => (
                  <div key={v.id} className="text-xs text-[#a99b88] flex justify-between gap-2">
                    <span className="truncate">
                      #{v.caseNumber} {v.defendantName}
                    </span>
                    <span
                      className={`font-semibold shrink-0 ${
                        v.verdict === 'guilty' ? 'text-[#e07b6d]' : 'text-[#7ec495]'
                      }`}
                    >
                      {v.verdict === 'guilty' ? 'Guilty' : 'Not Guilty'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* === EVIDENCE TAB === */}
        {tab === 'evidence' && (
          <>
            <form onSubmit={handleSubmitEvidence} className="space-y-3 pb-4 border-b border-[#e6d6bc]/12">
              <div className="text-xs font-semibold text-[#f5efe4]">
                Present physical evidence
              </div>
              <input
                type="text"
                maxLength={60}
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="e.g. Half-eaten BLT"
                className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] placeholder-[#7d7061] focus:outline-none focus:border-[#d4a24c]"
              />
              <textarea
                rows={2}
                maxLength={180}
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                placeholder="Why does this prove anything?"
                className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] placeholder-[#7d7061] focus:outline-none focus:border-[#d4a24c] resize-none"
              />
              <div>
                <label className="block text-[11px] text-[#cbbca6] mb-1">
                  Physical 3D prop spawned in courtroom
                </label>
                <select
                  value={evProp}
                  onChange={(e) => setEvProp(e.target.value as EvidencePropKind)}
                  className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] focus:outline-none focus:border-[#d4a24c]"
                >
                  {EVIDENCE_PROPS.map((ep) => (
                    <option key={ep.kind} value={ep.kind}>
                      {ep.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={!evTitle.trim() || !snapshot.activeLawsuit}
                className="w-full rounded-lg bg-[#d4a24c] hover:bg-[#e1b35f] disabled:opacity-40 text-[#16100b] font-semibold text-xs py-2 cursor-pointer"
              >
                {snapshot.activeLawsuit ? 'Drop exhibit in court' : 'File a lawsuit first'}
              </button>
            </form>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#cbbca6]">Submitted exhibits</div>
              {!snapshot.activeLawsuit || snapshot.activeLawsuit.evidence.length === 0 ? (
                <p className="text-xs text-[#9c8e7c]">No evidence submitted for the current case yet.</p>
              ) : (
                snapshot.activeLawsuit.evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg bg-[#140f0c] border border-[#e6d6bc]/12 p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#f5efe4]">{ev.title}</span>
                      <span
                        className={`text-[11px] font-medium shrink-0 ${
                          ev.status === 'accepted'
                            ? 'text-[#7ec495]'
                            : ev.status === 'rejected'
                            ? 'text-[#e07b6d]'
                            : 'text-[#d4a24c]'
                        }`}
                      >
                        {ev.status === 'accepted'
                          ? 'Accepted'
                          : ev.status === 'rejected'
                          ? 'Rejected'
                          : 'Pending'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#b5a898]">{ev.description}</p>
                    <div className="text-[11px] text-[#8f8273]">
                      By {ev.submittedByName} · {ev.propKind}
                    </div>
                    {isJudge && ev.status === 'pending' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            send({ type: 'evidence:review', evidenceId: ev.id, status: 'accepted' })
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-[#2d6245] hover:bg-[#387956] text-xs text-white py-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            send({ type: 'evidence:review', evidenceId: ev.id, status: 'rejected' })
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-[#7f2828] hover:bg-[#9c3232] text-xs text-white py-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* === ROLES & WITNESSES TAB === */}
        {tab === 'roles' && (
          <>
            <div className="space-y-2 pb-4 border-b border-[#e6d6bc]/12">
              <div className="text-xs font-semibold text-[#f5efe4]">Choose your role</div>
              <p className="text-[11px] text-[#a99b88]">
                Everyone stays at their role seat and can look around freely. Extra Lawyers or
                Witnesses automatically stand once seats are filled.
              </p>
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {(
                  [
                    'lawyer_plaintiff',
                    'lawyer_defendant',
                    'witness',
                    'judge',
                  ] as CourtRole[]
                ).map((role) => {
                  const active = local?.role === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => send({ type: 'player:role', role, witnessSide })}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#d4a24c] bg-[#d4a24c]/18 text-[#f5efe4]'
                          : 'border-[#e6d6bc]/12 bg-[#140f0c] text-[#cbbca6] hover:border-[#e6d6bc]/30'
                      }`}
                    >
                      <span>{ROLE_LABELS[role]}</span>
                      <span style={{ color: ROLE_COLORS[role] }}>
                        {active ? 'Current' : 'Switch'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Witness Testimony box */}
            <form onSubmit={handleTestify} className="space-y-2.5 pb-4 border-b border-[#e6d6bc]/12">
              <div className="text-xs font-semibold text-[#f5efe4]">Witness testimony</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#120d0a]">
                {(['plaintiff', 'neutral', 'defendant'] as WitnessSide[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setWitnessSide(s)}
                    className={`py-1 text-[11px] font-medium rounded capitalize cursor-pointer ${
                      witnessSide === s ? 'bg-white/15 text-[#f5efe4]' : 'text-[#9e907e]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                maxLength={220}
                value={testimonyText}
                onChange={(e) => setTestimonyText(e.target.value)}
                placeholder="State what you supposedly saw…"
                className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] placeholder-[#7d7061] focus:outline-none focus:border-[#d4a24c] resize-none"
              />
              <button
                type="submit"
                disabled={!testimonyText.trim()}
                className="w-full rounded-lg bg-[#4a7450] hover:bg-[#588a5f] disabled:opacity-40 text-white font-semibold text-xs py-2 cursor-pointer"
              >
                Give testimony
              </button>
            </form>

            {/* Recent testimonies */}
            {snapshot.activeLawsuit && snapshot.activeLawsuit.testimonies.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#cbbca6]">On the record</div>
                {snapshot.activeLawsuit.testimonies.slice(0, 8).map((t) => (
                  <div key={t.id} className="text-xs text-[#d1c5b4] bg-[#140f0c] rounded p-2">
                    <span className="font-semibold">{t.witnessName}</span>{' '}
                    <span className="text-[#9e907e]">({t.side}):</span> “{t.text}”
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* === PLAYERS TAB === */}
        {tab === 'players' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-[#cbbca6]">
              <span>In courtroom ({snapshot.players.length})</span>
              <button
                type="button"
                onClick={() => send({ type: 'prop:resetAll' })}
                className="inline-flex items-center gap-1 text-[#d4a24c] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset furniture
              </button>
            </div>
            <div className="space-y-2">
              {snapshot.players.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg bg-[#140f0c] border border-[#e6d6bc]/12 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#f5efe4] truncate">
                      {p.name}
                      {p.id === localPlayerId ? ' (You)' : ''}
                    </div>
                    <div className="text-[11px] flex items-center gap-1.5 text-[#a99b88] font-mono-tabular">
                      <span style={{ color: ROLE_COLORS[p.role] }}>
                        {p.needsRoleChoice ? 'Choosing role…' : ROLE_LABELS[p.role]}
                      </span>
                      <span>·</span>
                      <span>
                        {p.wins}W / {p.losses}L
                      </span>
                      {p.isSpeaking && <span>· Speaking</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(isJudge ||
                      local?.role === 'plaintiff' ||
                      local?.role === 'defendant' ||
                      local?.role === 'lawyer_plaintiff' ||
                      local?.role === 'lawyer_defendant') &&
                      p.id !== snapshot.judgeId && (
                        <button
                          type="button"
                          onClick={() => send({ type: 'witness:call', witnessId: p.id })}
                          className="text-[11px] px-2 py-1 rounded bg-white/8 hover:bg-white/15 text-[#f5efe4] cursor-pointer"
                          title="Call to witness stand"
                        >
                          Call
                        </button>
                      )}
                    {isJudge && p.id !== localPlayerId && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            send({
                              type: 'judge:mutePlayer',
                              targetId: p.id,
                              muted: !p.mutedByJudge,
                            })
                          }
                          className="p-1.5 rounded bg-white/8 hover:bg-white/15 text-[#cbbca6] cursor-pointer"
                          title={p.mutedByJudge ? 'Unmute player' : 'Mute player'}
                        >
                          {p.mutedByJudge ? (
                            <MicOff className="w-3.5 h-3.5 text-[#e07b6d]" />
                          ) : (
                            <Mic className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => send({ type: 'judge:transfer', targetId: p.id })}
                          className="p-1.5 rounded bg-white/8 hover:bg-white/15 text-[#d4a24c] cursor-pointer"
                          title="Pass the Judge gavel"
                        >
                          <Gavel className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* === SETTINGS TAB === */}
        {tab === 'settings' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#f5efe4]">Microphone</div>
              <div className="rounded-lg border border-[#e6d6bc]/15 bg-[#120d0a] px-3 py-2.5 text-xs text-[#e6dccb] flex items-center gap-2">
                <Mic className="w-3.5 h-3.5 text-[#7ec495] shrink-0" />
                <span>Always on (24/7) · heard by distance</span>
              </div>
              {micError && (
                <div className="space-y-2">
                  <p className="text-xs text-[#e07b6d]">{micError}</p>
                  <button
                    type="button"
                    onClick={() => onVoiceModeChange('open')}
                    className="rounded-lg border border-[#d4a24c]/40 px-3 py-1.5 text-xs text-[#f5efe4] hover:bg-white/5 cursor-pointer"
                  >
                    Retry microphone access
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-xs text-[#cbbca6]">
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" /> Voice volume
                </span>
                <span className="font-mono-tabular">{Math.round(voiceVolume * 100)}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={1.4}
                step={0.05}
                value={voiceVolume}
                onChange={(e) => onVoiceVolumeChange(Number(e.target.value))}
                className="w-full accent-[#d4a24c]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-xs text-[#cbbca6]">
                <span>SFX volume</span>
                <span className="font-mono-tabular">{Math.round(sfxVolume * 100)}%</span>
              </label>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => onSfxVolumeChange(Number(e.target.value))}
                className="w-full accent-[#d4a24c]"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#f5efe4]">Camera view</div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#120d0a]">
                <button
                  type="button"
                  onClick={() => onCameraModeChange('third')}
                  className={`py-1.5 text-xs font-medium rounded cursor-pointer ${
                    cameraMode === 'third' ? 'bg-[#d4a24c] text-[#17110c]' : 'text-[#b5a898]'
                  }`}
                >
                  Third person
                </button>
                <button
                  type="button"
                  onClick={() => onCameraModeChange('first')}
                  className={`py-1.5 text-xs font-medium rounded cursor-pointer ${
                    cameraMode === 'first' ? 'bg-[#d4a24c] text-[#17110c]' : 'text-[#b5a898]'
                  }`}
                >
                  First person
                </button>
              </div>
            </div>

            <label className="flex items-center justify-between text-xs text-[#cbbca6] cursor-pointer">
              <span>Dramatic verdict splatter effects</span>
              <input
                type="checkbox"
                checked={bloodEnabled}
                onChange={(e) => onBloodEnabledChange(e.target.checked)}
                className="accent-[#d4a24c] w-4 h-4"
              />
            </label>

            {isJudge && (
              <button
                type="button"
                onClick={() => send({ type: 'judge:clearBlood' })}
                className="w-full rounded-lg border border-[#e6d6bc]/18 hover:bg-white/5 text-xs text-[#cbbca6] py-2 cursor-pointer"
              >
                Clean courtroom floor
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
