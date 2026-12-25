import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  FileText,
  LogOut,
  Scale,
  Settings,
  Users,
} from 'lucide-react';
import { CourtDrawer, type DrawerTab } from './components/CourtDrawer';
import { EmoteWheel } from './components/EmoteWheel';
import { JudgeActionsWheel } from './components/JudgeActionsWheel';
import { MainMenu } from './components/MainMenu';
import { SkinMenu } from './components/SkinMenu';
import { CourtroomAudio } from './game/audioEngine';
import { CourtroomEngine } from './game/courtroomEngine';
import { NetworkClient, type ConnectionState } from './game/networkClient';
import {
  ACCUSATION_PRESETS,
  ROLE_LABELS,
  type ClientMessage,
  type EmoteKind,
  type PlayerSkin,
  type RoomSnapshot,
  type ServerMessage,
  type VerdictRecord,
} from './game/types';
import { VoiceChatManager, type VoiceMode } from './game/voiceChat';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CourtroomEngine | null>(null);
  const netRef = useRef<NetworkClient | null>(null);
  const voiceRef = useRef<VoiceChatManager | null>(null);
  const audioRef = useRef<CourtroomAudio | null>(null);
  const playerIdRef = useRef<string | null>(null);
  const primaryPlayerIdRef = useRef<string | null>(null);

  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('lawsuit');
  const [copiedCode, setCopiedCode] = useState(false);

  const [activeVerdict, setActiveVerdict] = useState<VerdictRecord | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [voiceMode, setVoiceMode] = useState<VoiceMode>('open');
  const [voiceVolume, setVoiceVolume] = useState(1.0);
  const [sfxVolume, setSfxVolume] = useState(0.95);
  const [cameraMode, setCameraMode] = useState<'third' | 'first'>('first');
  const [bloodEnabled, setBloodEnabled] = useState(true);
  const [suerTargetId, setSuerTargetId] = useState('');
  const [suerAccusation, setSuerAccusation] = useState('');
  const [verdictPickerOpen, setVerdictPickerOpen] = useState(false);
  const [verdictSecondsLeft, setVerdictSecondsLeft] = useState(5);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  const [skinMenuOpen, setSkinMenuOpen] = useState(false);
  const [midJoinRoleOpen, setMidJoinRoleOpen] = useState(false);
  const [judgeActionsOpen, setJudgeActionsOpen] = useState(false);
  const [judgeTargetPlayerId, setJudgeTargetPlayerId] = useState<string | null>(null);
  const [furryUnlocked, setFurryUnlocked] = useState(() => {
    try {
      return localStorage.getItem('cc_furry_unlocked') === '1';
    } catch {
      return false;
    }
  });
  const [furryToast, setFurryToast] = useState<string | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  snapshotRef.current = snapshot;

  const send = useCallback((msg: ClientMessage) => {
    netRef.current?.send(msg);
  }, []);

  const showTempError = useCallback((msg: string) => {
    setErrorMsg(msg);
    window.setTimeout(() => setErrorMsg((prev) => (prev === msg ? null : prev)), 4200);
  }, []);

  const handleServerMessage = useCallback(
    (msg: ServerMessage) => {
      const engine = engineRef.current;
      const voice = voiceRef.current;

      switch (msg.type) {
        case 'welcome': {
          primaryPlayerIdRef.current = msg.playerId;
          playerIdRef.current = msg.playerId;
          setLocalPlayerId(msg.playerId);
          setSnapshot(msg.snapshot);
          setErrorMsg(null);
          engine?.setInRoom(true, msg.playerId);
          engine?.applySnapshot(msg.snapshot);
          // Shareable URL with room code
          const url = new URL(window.location.href);
          url.searchParams.set('room', msg.snapshot.roomCode);
          window.history.replaceState({}, '', url.toString());
          const hasLocalPuppets = msg.snapshot.players.filter((p) => (p.ownerId ?? p.id) === msg.playerId).length > 1;
          const aloneInRoom = msg.snapshot.players.every((p) => (p.ownerId ?? p.id) === msg.playerId);
          if (aloneInRoom && hasLocalPuppets) {
            voice?.setSoloMuted(true);
            setMicError(null);
          } else {
            // Always enable MIC 24/7 immediately upon entering multiplayer!
            voice?.setSoloMuted(false);
            voice?.setMode('open');
            window.setTimeout(() => setMicError(voice?.micError ?? null), 600);
          }
          // Connect WebRTC audio peers already in room (skip local solo puppets)
          for (const p of msg.snapshot.players) {
            if (p.id !== msg.playerId && (p.ownerId ?? p.id) !== msg.playerId) {
              voice?.connectToPeer(p.id, msg.playerId < p.id);
            }
          }
          // Mid-round joiners pick between Witness and Judge (2 simple buttons)
          setMidJoinRoleOpen(Boolean(msg.snapshot.lobbyStarted));
          break;
        }
        case 'snapshot': {
          setSnapshot(msg.snapshot);
          engine?.applySnapshot(msg.snapshot);
          break;
        }
        case 'error': {
          showTempError(msg.message);
          break;
        }
        case 'player:joined': {
          engine?.upsertPlayer(msg.player);
          setSnapshot((prev) => {
            if (!prev) return prev;
            if (prev.players.some((p) => p.id === msg.player.id)) return prev;
            return { ...prev, players: [...prev.players, msg.player] };
          });
          if (
            primaryPlayerIdRef.current &&
            msg.player.id !== primaryPlayerIdRef.current &&
            (msg.player.ownerId ?? msg.player.id) !== primaryPlayerIdRef.current
          ) {
            voice?.connectToPeer(msg.player.id, primaryPlayerIdRef.current < msg.player.id);
          }
          break;
        }
        case 'player:left': {
          engine?.removePlayer(msg.playerId);
          voice?.disconnectPeer(msg.playerId);
          setSnapshot((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              judgeId: msg.newJudgeId,
              hostId: msg.newHostId,
              players: prev.players.filter((p) => p.id !== msg.playerId),
            };
          });
          break;
        }
        case 'player:moved': {
          engine?.updateRemotePlayerMove(
            msg.id,
            msg.x,
            msg.y,
            msg.z,
            msg.yaw,
            msg.vy,
            msg.isMoving,
            msg.isSprinting
          );
          break;
        }
        case 'player:updated': {
          engine?.upsertPlayer(msg.player);
          setSnapshot((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              players: prev.players.map((p) => (p.id === msg.player.id ? msg.player : p)),
            };
          });
          break;
        }
        case 'player:ragdoll': {
          engine?.triggerRagdoll(msg.id, msg.vx, msg.vz, msg.until);
          break;
        }
        case 'props:tick': {
          engine?.applyPropsTick(msg.props);
          break;
        }
        case 'prop:spawned': {
          engine?.upsertProp(msg.prop);
          break;
        }
        case 'prop:removed': {
          engine?.removeProp(msg.propId);
          break;
        }
        case 'props:full': {
          engine?.replaceAllProps(msg.props);
          break;
        }
        case 'effect:gavel': {
          engine?.triggerGavelEffect(msg.intensity);
          break;
        }
        case 'effect:objection': {
          audioRef.current?.playObjection();
          break;
        }
        case 'effect:paperBurst': {
          engine?.triggerPaperBurst(msg.x, msg.y, msg.z);
          break;
        }
        case 'effect:tomatoSplash': {
          engine?.triggerTomatoSplash(msg.x, msg.y, msg.z, msg.nx, msg.ny, msg.nz);
          break;
        }
        case 'effect:dynamiteExplosion': {
          engine?.triggerDynamiteExplosion(msg.x, msg.y, msg.z);
          break;
        }
        case 'effect:confettiBlast': {
          engine?.triggerConfettiBlast(msg.x, msg.y, msg.z, msg.dirX, msg.dirY, msg.dirZ);
          break;
        }
        case 'effect:lieDetector': {
          engine?.triggerLieDetectorEffect(msg.phase);
          break;
        }
        case 'effect:magnet': {
          engine?.triggerMagnetEffect(msg.active);
          break;
        }
        case 'effect:clearBlood': {
          engine?.clearBlood();
          break;
        }
        case 'effect:verdict': {
          engine?.triggerVerdictEffect(msg.record.verdict, msg.defendantPos);
          setActiveVerdict(msg.record);
          window.setTimeout(() => {
            setActiveVerdict((curr) => (curr?.id === msg.record.id ? null : curr));
          }, 4700);
          break;
        }
        case 'effect:witnessCalled': {
          audioRef.current?.playGavel(false);
          break;
        }
        case 'effect:emote': {
          if (msg.playerId !== playerIdRef.current) {
            engine?.triggerEmoteSound(msg.emote);
          }
          break;
        }
        case 'feed:item': {
          setSnapshot((prev) => {
            if (!prev) return prev;
            if (prev.feed.some((f) => f.id === msg.item.id)) return prev;
            return { ...prev, feed: [msg.item, ...prev.feed].slice(0, 60) };
          });
          break;
        }
        case 'local:switched': {
          playerIdRef.current = msg.playerId;
          setLocalPlayerId(msg.playerId);
          engine?.setActiveLocalPlayerId(msg.playerId);
          setJudgeActionsOpen(false);
          setJudgeTargetPlayerId(null);
          break;
        }
        case 'rtc:offer':
          voice?.handleOffer(msg.fromId, msg.sdp);
          break;
        case 'rtc:answer':
          voice?.handleAnswer(msg.fromId, msg.sdp);
          break;
        case 'rtc:ice':
          voice?.handleIce(msg.fromId, msg.candidate);
          break;
      }
    },
    [showTempError]
  );

  // Initialize Three.js engine, audio, voice chat, and WebSocket once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const audio = new CourtroomAudio();
    audioRef.current = audio;

    const net = new NetworkClient(handleServerMessage, setConnState);
    netRef.current = net;
    net.connect();

    const voice = new VoiceChatManager(
      (m) => net.send(m),
      () => audio.getContext(),
      (isSpeaking, speechLevel) => {
        net.send({ type: 'player:voiceState', isSpeaking, speechLevel });
      }
    );
    voiceRef.current = voice;

    const engine = new CourtroomEngine(
      container,
      {
        send: (m) => net.send(m),
        onPromptChange: setPrompt,
        onRedButtonClick: () => {
          const snap = snapshotRef.current;
          const myId = playerIdRef.current;
          if (!snap || !myId) return;
          if (snap.players.length < 3) {
            showTempError(`Need at least 3 players in court to play (${snap.players.length}/3).`);
            return;
          }
          if (!snap.lobbyStarted) {
            showTempError('Wait for the host to start the court first.');
            return;
          }
          if (myId !== snap.judgeId) {
            showTempError('Only the Judge can slam the red verdict button.');
            return;
          }
          if (!snap.activeLawsuit) {
            showTempError('Wait for the Suer to choose a lawsuit first.');
            return;
          }
          setVerdictSecondsLeft(5);
          setVerdictPickerOpen(true);
          engineRef.current?.unlockPointer();
        },
        onGavelClick: () => {
          net.send({ type: 'judge:gavel', intensity: 'heavy' });
        },
        onBlueButtonClick: () => {
          audio.unlock();
          net.send({ type: 'lieDetector:trigger' });
        },
        onPlayerClick: (clickedId: string) => {
          setEmoteWheelOpen(false);
          setSkinMenuOpen(false);
          setDrawerOpen(false);
          setJudgeTargetPlayerId(clickedId);
          setJudgeActionsOpen(true);
        },
        onToggleJudgeActions: () => {
          setEmoteWheelOpen(false);
          setSkinMenuOpen(false);
          setDrawerOpen(false);
          setJudgeTargetPlayerId(null);
          setJudgeActionsOpen((v) => !v);
        },
        onToggleDrawer: () => setDrawerOpen((v) => !v),
        onToggleEmoteWheel: () => {
          setSkinMenuOpen(false);
          setDrawerOpen(false);
          setJudgeActionsOpen(false);
          setEmoteWheelOpen((v) => !v);
        },
        onToggleSkinMenu: () => {
          setEmoteWheelOpen(false);
          setDrawerOpen(false);
          setJudgeActionsOpen(false);
          setSkinMenuOpen((v) => !v);
        },
        onUnlockFurry: () => {
          setFurryUnlocked((prev) => {
            if (!prev) {
              try {
                localStorage.setItem('cc_furry_unlocked', '1');
              } catch {
                // ignore storage errors
              }
              setFurryToast('Secret Furry skin unlocked! Open Skin Menu (Z)');
              window.setTimeout(() => setFurryToast(null), 4000);
            }
            return true;
          });
        },
        onAddLocalPlayer: () => {
          const snap = snapshotRef.current;
          const primaryId = primaryPlayerIdRef.current;
          if (!snap || !primaryId) return;
          const hasRemote = snap.players.some((p) => (p.ownerId ?? p.id) !== primaryId);
          if (hasRemote) {
            showTempError('Solo local players (L) can only be added when you are alone.');
            return;
          }
          voiceRef.current?.setSoloMuted(true);
          setMicError(null);
          net.send({ type: 'local:add' });
        },
        onSwitchLocalPlayer: (dir: -1 | 1) => {
          const snap = snapshotRef.current;
          const primaryId = primaryPlayerIdRef.current;
          if (!snap || !primaryId) return;
          const owned = snap.players.filter((p) => (p.ownerId ?? p.id) === primaryId);
          if (owned.length <= 1) return;
          const currIdx = owned.findIndex((p) => p.id === playerIdRef.current);
          const safeIdx = currIdx >= 0 ? currIdx : 0;
          const nextIdx = (safeIdx + dir + owned.length) % owned.length;
          const next = owned[nextIdx];
          if (next) {
            net.send({ type: 'local:switch', targetId: next.id });
          }
        },
        onPointerLockChange: setPointerLocked,
        onContextLost: () => setWebglLost(true),
      },
      audio
    );
    engine.setVoiceChat(voice);
    engineRef.current = engine;

    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        setDrawerOpen(false);
        setEmoteWheelOpen(false);
        setSkinMenuOpen(false);
        setVerdictPickerOpen(false);
        setJudgeActionsOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);

    return () => {
      window.removeEventListener('keydown', onEsc);
      voice.dispose();
      engine.dispose();
      net.dispose();
      audio.dispose();
    };
  }, [handleServerMessage, showTempError]);

  const handleCreateLobby = (playerName: string, roomName: string) => {
    audioRef.current?.unlock();
    send({ type: 'room:create', playerName, roomName });
  };

  const handleJoinLobby = (playerName: string, roomCode: string) => {
    audioRef.current?.unlock();
    send({ type: 'room:join', playerName, roomCode });
  };

  const handleLeaveRoom = () => {
    send({ type: 'room:leave' });
    voiceRef.current?.dispose();
    const audio = audioRef.current!;
    const net = netRef.current!;
    const vc = new VoiceChatManager(
      (m) => net.send(m),
      () => audio.getContext(),
      (isSpeaking, speechLevel) => net.send({ type: 'player:voiceState', isSpeaking, speechLevel })
    );
    voiceRef.current = vc;
    engineRef.current?.setVoiceChat(vc);
    engineRef.current?.setInRoom(false, null);
    primaryPlayerIdRef.current = null;
    playerIdRef.current = null;
    setLocalPlayerId(null);
    setSnapshot(null);
    setDrawerOpen(false);
    setMidJoinRoleOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  const handleVoiceModeChange = (mode: VoiceMode) => {
    setVoiceMode(mode);
    audioRef.current?.unlock();
    voiceRef.current?.setMode(mode);
    window.setTimeout(() => setMicError(voiceRef.current?.micError ?? null), 400);
  };

  const handleVoiceVolumeChange = (v: number) => {
    setVoiceVolume(v);
    voiceRef.current?.setVolume(v);
  };

  const handleSfxVolumeChange = (v: number) => {
    setSfxVolume(v);
    audioRef.current?.setVolume(v);
  };

  const handleCameraModeChange = (m: 'third' | 'first') => {
    setCameraMode(m);
    engineRef.current?.setCameraMode(m);
  };

  const handleBloodEnabledChange = (enabled: boolean) => {
    setBloodEnabled(enabled);
    engineRef.current?.setBloodEnabled(enabled);
  };

  const copyCode = () => {
    if (!snapshot) return;
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.set('room', snapshot.roomCode);
    navigator.clipboard?.writeText(shareUrl.toString()).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const openTab = (t: DrawerTab) => {
    if (drawerOpen && drawerTab === t) {
      setDrawerOpen(false);
    } else {
      setDrawerTab(t);
      setDrawerOpen(true);
    }
  };

  const inRoom = Boolean(snapshot && localPlayerId);
  const primaryId = primaryPlayerIdRef.current;
  const ownedLocalPlayers =
    snapshot?.players.filter((p) => (p.ownerId ?? p.id) === primaryId) ?? [];
  const isAlone = Boolean(
    snapshot && primaryId && snapshot.players.every((p) => (p.ownerId ?? p.id) === primaryId)
  );
  const isSoloMode = Boolean(snapshot && isAlone && ownedLocalPlayers.length > 1);
  const activeLocalIdx = ownedLocalPlayers.findIndex((p) => p.id === localPlayerId);

  const localPlayer = snapshot?.players.find((p) => p.id === localPlayerId) ?? null;
  const isHost = Boolean(
    snapshot && primaryId && (snapshot.hostId === primaryId || snapshot.hostId === localPlayerId)
  );
  const isSuer = Boolean(snapshot && localPlayerId && snapshot.suerId === localPlayerId);
  const hostName = snapshot?.players.find((p) => p.id === snapshot.hostId)?.name ?? 'Host';
  const suerName = snapshot?.players.find((p) => p.id === snapshot.suerId)?.name ?? 'the Suer';
  const suerOwnedLocally = Boolean(
    snapshot?.suerId && ownedLocalPlayers.some((p) => p.id === snapshot.suerId)
  );
  const suerTargets =
    snapshot?.players.filter((p) => p.id !== localPlayerId) ?? [];
  const selectedSuerTarget =
    suerTargetId && suerTargets.some((p) => p.id === suerTargetId)
      ? suerTargetId
      : suerTargets[0]?.id ?? '';

  const showSuerChooser = Boolean(
    snapshot && snapshot.lobbyStarted && !snapshot.activeLawsuit && isSuer && !drawerOpen
  );

  // Mute all voices & mic automatically in Solo Mode so you never hear yourself
  useEffect(() => {
    voiceRef.current?.setSoloMuted(isSoloMode);
    if (isSoloMode) {
      setMicError(null);
    }
  }, [isSoloMode]);

  // Unlock cursor automatically whenever UI overlays open so players can click buttons/forms
  const anyOverlayOpen =
    drawerOpen ||
    showSuerChooser ||
    verdictPickerOpen ||
    emoteWheelOpen ||
    skinMenuOpen ||
    midJoinRoleOpen ||
    judgeActionsOpen;
  useEffect(() => {
    engineRef.current?.setOverlayOpen(anyOverlayOpen);
    if (!anyOverlayOpen && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [anyOverlayOpen]);

  // 5-second countdown for Judge's red-button verdict choice
  useEffect(() => {
    if (!verdictPickerOpen) return;
    const endAt = Date.now() + 5000;
    const id = window.setInterval(() => {
      const left = Math.max(0, (endAt - Date.now()) / 1000);
      setVerdictSecondsLeft(left);
      if (left <= 0) {
        window.clearInterval(id);
        setVerdictPickerOpen(false);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [verdictPickerOpen]);

  const handleChooseVerdict = (verdict: 'guilty' | 'not_guilty') => {
    setVerdictPickerOpen(false);
    send({ type: 'judge:verdict', verdict });
  };

  const handleSelectEmote = (emote: EmoteKind) => {
    audioRef.current?.unlock();
    engineRef.current?.triggerEmoteSound(emote);
    send({ type: 'player:emote', emote });
  };

  const handleSkinChange = (skin: PlayerSkin) => {
    send({ type: 'player:skin', skin });
  };

  // Lightweight cooldown clock only while Dynamite is on cooldown
  const dynamiteCooldownUntil = localPlayer?.dynamiteCooldownUntil ?? 0;
  useEffect(() => {
    if (dynamiteCooldownUntil <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= dynamiteCooldownUntil) {
        window.clearInterval(id);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [dynamiteCooldownUntil]);

  const dynamiteRemainingSec = Math.max(0, Math.ceil((dynamiteCooldownUntil - nowMs) / 1000));
  const dynamiteCooldownLabel = `${Math.floor(dynamiteRemainingSec / 60)}:${String(
    dynamiteRemainingSec % 60
  ).padStart(2, '0')}`;

  const handleSuerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSuerTarget || !suerAccusation.trim()) return;
    send({
      type: 'lawsuit:file',
      defendantId: selectedSuerTarget,
      accusation: suerAccusation.trim(),
    });
    setSuerAccusation('');
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#140f0c]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={mountRef} className="w-full h-full" />

      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140f0c] text-[#f5efe4] p-6 text-center">
          <div>
            <h2 className="font-display text-2xl mb-2">Graphics context paused</h2>
            <p className="text-sm text-[#cbbca6]">Reload this page to restore the 3D courtroom.</p>
          </div>
        </div>
      )}

      {/* Main Menu over the live sunlit 3D courtroom */}
      {!inRoom && (
        <MainMenu
          connectionState={connState}
          errorMessage={errorMsg}
          onCreateLobby={handleCreateLobby}
          onJoinLobby={handleJoinLobby}
        />
      )}

      {/* === IN-ROOM HUD === */}
      {inRoom && snapshot && (
        <>
          {/* Minimal Top-Left Room & Active Case Strip */}
          <div
            className="fixed top-3.5 left-4 z-20 flex items-center gap-3 rounded-lg border border-[#e6d6bc]/15 px-3.5 py-2 text-xs"
            style={{ backgroundColor: 'rgba(20, 15, 12, 0.86)' }}
          >
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-[#d4a24c] hover:text-[#e6be73] cursor-pointer whitespace-nowrap"
              title="Copy room code"
            >
              <span>{snapshot.roomCode}</span>
              <Copy className="w-3 h-3" />
              {copiedCode && <span className="font-sans text-[11px] text-[#7ec495]">Copied</span>}
            </button>
            <span className="text-[#6b5f52]" aria-hidden="true">·</span>
            <span className="text-[#e6dccb] font-mono-tabular whitespace-nowrap">
              {snapshot.players.length} in court
            </span>
            {localPlayer && (
              <>
                <span className="text-[#6b5f52]" aria-hidden="true">·</span>
                <span className="text-[#cbbca6] whitespace-nowrap">
                  {isSoloMode ? `${localPlayer.name} · ` : ''}
                  {ROLE_LABELS[localPlayer.role]}
                  {!localPlayer.seatedSeatId ? ' (Standing)' : ''}
                </span>
              </>
            )}
            {isSoloMode && (
              <>
                <span className="text-[#6b5f52]" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#7ec495] font-medium whitespace-nowrap">
                  Solo {activeLocalIdx + 1}/{ownedLocalPlayers.length} (Voices Off)
                </span>
              </>
            )}
            {snapshot.activeLawsuit && (
              <>
                <span className="hidden md:inline text-[#6b5f52]" aria-hidden="true">·</span>
                <span className="hidden md:inline text-[#f5efe4] max-w-[260px] truncate">
                  {snapshot.activeLawsuit.plaintiffName} vs {snapshot.activeLawsuit.defendantName}: “
                  {snapshot.activeLawsuit.accusation}”
                </span>
              </>
            )}
          </div>

          {/* Minimal Top-Right Utility Triggers */}
          <div
            className="fixed top-3.5 right-4 z-20 flex items-center gap-1 rounded-lg border border-[#e6d6bc]/15 p-1"
            style={{ backgroundColor: 'rgba(20, 15, 12, 0.86)' }}
          >
            <button
              type="button"
              onClick={() => openTab('lawsuit')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                drawerOpen && drawerTab === 'lawsuit'
                  ? 'bg-[#d4a24c] text-[#17110c]'
                  : 'text-[#e6dccb] hover:bg-white/8'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Docket</span>
            </button>
            <button
              type="button"
              onClick={() => openTab('evidence')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                drawerOpen && drawerTab === 'evidence'
                  ? 'bg-[#d4a24c] text-[#17110c]'
                  : 'text-[#e6dccb] hover:bg-white/8'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Evidence</span>
            </button>
            <button
              type="button"
              onClick={() => openTab('players')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                drawerOpen && drawerTab === 'players'
                  ? 'bg-[#d4a24c] text-[#17110c]'
                  : 'text-[#e6dccb] hover:bg-white/8'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Players</span>
            </button>
            <button
              type="button"
              onClick={() => openTab('settings')}
              className={`p-1.5 rounded-md cursor-pointer ${
                drawerOpen && drawerTab === 'settings'
                  ? 'bg-[#d4a24c] text-[#17110c]'
                  : 'text-[#cbbca6] hover:bg-white/8 hover:text-[#f5efe4]'
              }`}
              title="Settings"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="p-1.5 rounded-md text-[#cbbca6] hover:bg-[#7f2828]/60 hover:text-white cursor-pointer"
              title="Leave courtroom"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Subtle recent event line bottom-left (max 3 quiet lines, non-intrusive) */}
          {!drawerOpen && snapshot.feed.length > 0 && (
            <div className="fixed bottom-24 left-4 z-10 max-w-[300px] pointer-events-none space-y-1">
              {snapshot.feed.slice(0, 3).map((item, idx) => (
                <div
                  key={item.id}
                  className="text-xs px-2.5 py-1 rounded text-[#e6dccb] truncate"
                  style={{
                    backgroundColor: 'rgba(18, 13, 10, 0.72)',
                    opacity: idx === 0 ? 1 : idx === 1 ? 0.78 : 0.56,
                  }}
                >
                  <span className="font-semibold text-[#d4a24c]">{item.senderName}:</span>{' '}
                  {item.text}
                </div>
              ))}
            </div>
          )}

          {/* Host-controlled Lobby Bar before court starts */}
          {!snapshot.lobbyStarted && (
            <div
              className="fixed top-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 rounded-lg border border-[#d4a24c]/40 px-4 py-2 text-xs text-[#f5efe4] whitespace-nowrap"
              style={{ backgroundColor: 'rgba(20, 15, 12, 0.92)' }}
            >
              {isHost ? (
                <>
                  <span>
                    Lobby ready ·{' '}
                    <span className="font-mono-tabular text-[#d4a24c]">
                      {snapshot.players.length}/3
                    </span>{' '}
                    min players
                    {isAlone && snapshot.players.length < 3 && (
                      <span className="text-[#9cc9ab] ml-1.5">
                        · Press <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">L</kbd> for Solo (+1)
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={snapshot.players.length < 3}
                    onClick={() => send({ type: 'lobby:start' })}
                    className="rounded-md bg-[#d4a24c] hover:bg-[#e1b35f] disabled:opacity-40 text-[#17110c] font-semibold px-3 py-1 cursor-pointer"
                  >
                    Start Court
                  </button>
                </>
              ) : (
                <span>
                  Waiting for host <span className="text-[#d4a24c] font-semibold">{hostName}</span>{' '}
                  to start court ·{' '}
                  <span className="font-mono-tabular text-[#d4a24c]">
                    {snapshot.players.length}/3
                  </span>
                </span>
              )}
            </div>
          )}

          {/* After court starts: wait banner for non-suers while Suer picks the lawsuit */}
          {snapshot.lobbyStarted && !snapshot.activeLawsuit && !isSuer && (
            <div
              className="fixed top-16 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-[#d4a24c]/35 px-4 py-1.5 text-xs text-[#f5efe4] whitespace-nowrap"
              style={{ backgroundColor: 'rgba(20, 15, 12, 0.88)' }}
            >
              Waiting for <span className="text-[#d4a24c] font-semibold">{suerName}</span> to choose
              the lawsuit
              {isSoloMode && suerOwnedLocally ? ' · Press < or > to switch to them' : '…'}
            </div>
          )}

          {/* Floating Lawsuit Chooser right in front of the Suer when court is in session */}
          {snapshot.lobbyStarted && !snapshot.activeLawsuit && isSuer && !drawerOpen && (
            <form
              onSubmit={handleSuerSubmit}
              className="fixed top-20 left-1/2 -translate-x-1/2 z-30 w-[min(420px,92vw)] rounded-xl border border-[#d4a24c]/45 p-4 space-y-3 shadow-2xl"
              style={{ backgroundColor: 'rgba(20, 15, 12, 0.94)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-[#f5efe4]">
                  Choose the Lawsuit
                </h3>
                <span className="text-[11px] font-medium text-[#d4a24c]">You are the Suer</span>
              </div>
              <div>
                <label className="block text-[11px] text-[#cbbca6] mb-1">Who are you suing?</label>
                <select
                  value={selectedSuerTarget}
                  onChange={(e) => setSuerTargetId(e.target.value)}
                  className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] focus:outline-none focus:border-[#d4a24c]"
                >
                  {suerTargets.map((p) => (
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
                  value={suerAccusation}
                  onChange={(e) => setSuerAccusation(e.target.value)}
                  placeholder="What did they do?"
                  className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3 py-2 text-xs text-[#f5efe4] placeholder-[#7d7061] focus:outline-none focus:border-[#d4a24c] resize-none"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {ACCUSATION_PRESETS.slice(0, 3).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSuerAccusation(preset)}
                      className="text-[11px] text-[#cbbca6] hover:text-[#f5efe4] border border-[#e6d6bc]/15 rounded px-2 py-0.5 cursor-pointer"
                    >
                      {preset.slice(0, 26)}…
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={!selectedSuerTarget || !suerAccusation.trim()}
                className="w-full rounded-lg bg-[#d4a24c] hover:bg-[#e1b35f] disabled:opacity-40 text-[#17110c] font-semibold text-xs py-2 cursor-pointer"
              >
                File Lawsuit
              </button>
            </form>
          )}

          {/* Subtle center crosshair dot when mouse is locked */}
          {pointerLocked && !anyOverlayOpen && (
            <div className="fixed inset-0 z-10 flex items-center justify-center pointer-events-none">
              <div
                className="w-1.5 h-1.5 rounded-full border border-[#140f0c]/80"
                style={{ backgroundColor: 'rgba(245, 239, 228, 0.85)' }}
              />
            </div>
          )}

          {/* Contextual Interaction Prompt (only when hovering physical objects or holding an item) */}
          {prompt && (
            <div
              className="fixed bottom-6 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-[#d4a24c]/35 px-4 py-1.5 text-xs font-medium text-[#f5efe4] pointer-events-none whitespace-nowrap"
              style={{ backgroundColor: 'rgba(20, 15, 12, 0.88)' }}
            >
              {prompt}
            </div>
          )}

          {/* Quiet bottom-right keybind & Dynamite cooldown indicator (no action bar) */}
          {!drawerOpen && (
            <div
              className="fixed bottom-3.5 right-4 z-10 flex items-center gap-2.5 rounded-lg border border-[#e6d6bc]/15 px-2.5 py-1.5 text-[11px] text-[#cbbca6] pointer-events-none select-none"
              style={{ backgroundColor: 'rgba(20, 15, 12, 0.78)' }}
            >
              {localPlayer?.canWalk && (
                <>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[#7ec495] font-semibold">
                    <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                      WASD
                    </kbd>
                    <span>Free!</span>
                  </span>
                  <span className="text-[#6b5f52]" aria-hidden="true">·</span>
                </>
              )}
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                  1
                </kbd>
                <span>Tomato</span>
              </span>
              <span className="text-[#6b5f52]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                  2
                </kbd>
                <span className={dynamiteRemainingSec > 0 ? 'text-[#e0936d] font-mono-tabular' : ''}>
                  {dynamiteRemainingSec > 0 ? `TNT ${dynamiteCooldownLabel}` : 'Dynamite'}
                </span>
              </span>
              <span className="text-[#6b5f52]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                  3
                </kbd>
                <span>Confetti</span>
              </span>
              <span className="text-[#6b5f52]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                  4
                </kbd>
                <span>Megaphone</span>
              </span>
              {localPlayer?.role === 'judge' && (
                <>
                  <span className="text-[#6b5f52]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-sky-300 font-semibold">
                    <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-sky-400/20 text-sky-200 text-[10px]">
                      Q
                    </kbd>
                    <span>Actions</span>
                  </span>
                </>
              )}
              <span className="text-[#6b5f52]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                  B
                </kbd>
                <span>Emote</span>
              </span>
              <span className="text-[#6b5f52]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                  Z
                </kbd>
                <span>Skin</span>
              </span>
              <span className="text-[#6b5f52]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                  X
                </kbd>
                <span>Orbit</span>
              </span>
              {isAlone && (
                <>
                  <span className="text-[#6b5f52]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[#9cc9ab]">
                    <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                      L
                    </kbd>
                    <span>+1 Local</span>
                  </span>
                </>
              )}
              {isSoloMode && (
                <>
                  <span className="text-[#6b5f52]" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[#9cc9ab]">
                    <kbd className="font-mono-tabular px-1 py-0.5 rounded bg-white/10 text-[#f5efe4] text-[10px]">
                      &lt; &gt;
                    </kbd>
                    <span>Switch</span>
                  </span>
                </>
              )}
              <span className="text-[#6b5f52]" aria-hidden="true">·</span>
              <span className="whitespace-nowrap text-[#a89a88]">
                {pointerLocked ? 'MMB unlock' : 'Click lock'}
              </span>
            </div>
          )}

          {/* Brief Error Toast */}
          {errorMsg && (
            <div
              className="fixed top-28 left-1/2 -translate-x-1/2 z-40 rounded-lg border border-[#e07b6d]/50 px-4 py-2 text-xs text-[#ffd8d1]"
              style={{ backgroundColor: 'rgba(65, 18, 18, 0.94)' }}
              role="alert"
            >
              {errorMsg}
            </div>
          )}

          {/* Dramatic Verdict Reveal Banner */}
          {activeVerdict && (
            <div
              className="fixed top-20 left-1/2 z-40 pointer-events-none animate-verdict w-[min(460px,90vw)] text-center rounded-xl border px-6 py-4"
              style={{
                backgroundColor:
                  activeVerdict.verdict === 'guilty'
                    ? 'rgba(72, 12, 12, 0.95)'
                    : 'rgba(20, 56, 36, 0.95)',
                borderColor: activeVerdict.verdict === 'guilty' ? '#c74848' : '#58a878',
                boxShadow: '0 16px 46px rgba(0,0,0,0.65)',
              }}
            >
              <div className="font-display text-4xl font-bold text-[#fff8ef]">
                {activeVerdict.verdict === 'guilty' ? 'Guilty' : 'Not Guilty'}
              </div>
              <div className="mt-1.5 text-xs text-[#efe3d4]">
                {activeVerdict.plaintiffName} vs {activeVerdict.defendantName} · Judge{' '}
                {activeVerdict.judgeName}
              </div>
              <div className="mt-1 text-xs text-[#d6c8b6] italic">
                “{activeVerdict.accusation}”
              </div>
            </div>
          )}

          {/* 5-second Verdict Picker opened by clicking the physical Red Button */}
          {verdictPickerOpen && snapshot.activeLawsuit && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              style={{ backgroundColor: 'rgba(10, 8, 6, 0.58)' }}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setVerdictPickerOpen(false);
              }}
            >
              <div
                className="w-full max-w-md rounded-2xl border-2 border-[#d4a24c]/55 p-6 text-center shadow-2xl space-y-4"
                style={{ backgroundColor: 'rgba(22, 16, 13, 0.96)' }}
              >
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#d4a24c]">
                  Judge&apos;s Final Verdict
                </div>
                <div className="font-display text-2xl font-bold text-[#fff8ef]">
                  {snapshot.activeLawsuit.defendantName}
                </div>
                <div className="text-xs text-[#d6c8b6] italic">
                  “{snapshot.activeLawsuit.accusation}”
                </div>

                {/* 5-second countdown bar */}
                <div className="space-y-1.5">
                  <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#d4a24c] transition-[width] duration-75"
                      style={{ width: `${Math.max(0, Math.min(100, (verdictSecondsLeft / 5) * 100))}%` }}
                    />
                  </div>
                  <div className="text-xs font-mono-tabular text-[#f5efe4]">
                    {Math.ceil(verdictSecondsLeft)}s remaining
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleChooseVerdict('not_guilty')}
                    className="rounded-xl bg-[#276b45] hover:bg-[#318556] border-2 border-[#58c488] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
                  >
                    NOT GUILTY
                    <div className="text-[10px] font-normal text-emerald-100/80 mt-0.5">
                      Free to walk around!
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChooseVerdict('guilty')}
                    className="rounded-xl bg-[#9c1c1c] hover:bg-[#bd2424] border-2 border-[#f87171] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
                  >
                    GUILTY
                    <div className="text-[10px] font-normal text-red-100/80 mt-0.5">
                      Explode out of court!
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Mid-Round Join 2-Button Role Picker (Witness or Judge) */}
          {midJoinRoleOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              style={{ backgroundColor: 'rgba(10, 8, 6, 0.72)' }}
            >
              <div
                className="w-full max-w-md rounded-2xl border-2 border-[#d4a24c]/55 p-6 text-center shadow-2xl space-y-4"
                style={{ backgroundColor: 'rgba(22, 16, 13, 0.97)' }}
              >
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#d4a24c]">
                  Court Is In Session
                </div>
                <div className="font-display text-2xl font-bold text-[#fff8ef]">
                  Take Your Seat
                </div>
                <p className="text-xs text-[#cbbca6]">
                  Choose how you want to enter this active trial.
                </p>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      send({ type: 'room:pickMidJoinRole', role: 'witness' });
                      setMidJoinRoleOpen(false);
                    }}
                    className="rounded-xl bg-[#274b36] hover:bg-[#316145] border-2 border-[#6f9c72] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
                  >
                    WITNESS
                    <div className="text-[10px] font-normal text-emerald-100/80 mt-1">
                      Testify &amp; react in court
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      send({ type: 'room:pickMidJoinRole', role: 'judge' });
                      setMidJoinRoleOpen(false);
                    }}
                    className="rounded-xl bg-[#6e4c1a] hover:bg-[#8a6021] border-2 border-[#d4a24c] text-white font-extrabold text-sm py-4 px-3 shadow-lg cursor-pointer transition-transform hover:scale-[1.03] active:scale-95"
                  >
                    JUDGE
                    <div className="text-[10px] font-normal text-amber-100/80 mt-1">
                      Take the bench &amp; gavel
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Secret Furry Unlock Toast */}
          {furryToast && (
            <div
              className="fixed top-28 left-1/2 -translate-x-1/2 z-50 rounded-lg border border-sky-400/60 px-4 py-2 text-xs font-bold text-sky-100 shadow-xl"
              style={{ backgroundColor: 'rgba(14, 34, 52, 0.95)' }}
            >
              🐱 {furryToast}
            </div>
          )}

          {/* Emote Wheel (B) */}
          <EmoteWheel
            open={emoteWheelOpen}
            onSelect={handleSelectEmote}
            onClose={() => setEmoteWheelOpen(false)}
          />

          {/* Skin Menu (Z) */}
          <SkinMenu
            open={skinMenuOpen}
            skin={localPlayer?.skin ?? { gender: 'boy', hairColor: 'brown', furry: false }}
            furryUnlocked={furryUnlocked}
            onChange={handleSkinChange}
            onClose={() => setSkinMenuOpen(false)}
          />

          {/* Judge Actions Wheel (Q or Click Player) */}
          <JudgeActionsWheel
            open={judgeActionsOpen}
            preselectedTargetId={judgeTargetPlayerId}
            players={snapshot.players}
            judgeId={snapshot.judgeId}
            plaintiffId={snapshot.activeLawsuit?.plaintiffId ?? null}
            defendantId={snapshot.activeLawsuit?.defendantId ?? null}
            lieDetectorActive={Boolean(snapshot.lieDetector?.active)}
            onStartLieDetector={(targetId) => {
              send({ type: 'lieDetector:start', targetId });
            }}
            onToggleMagnet={(targetId) => {
              send({ type: 'judge:toggleMagnet', targetId });
            }}
            onReturnBench={() => {
              send({ type: 'judge:returnBench' });
            }}
            onClose={() => {
              setJudgeActionsOpen(false);
              setJudgeTargetPlayerId(null);
            }}
          />

          {/* Zero bottom action buttons — physical 3D Red Button and Hammer live on the Judge's bench */}

          {/* Slide-over Court Docket Drawer */}
          <CourtDrawer
            open={drawerOpen}
            tab={drawerTab}
            onTabChange={setDrawerTab}
            onClose={() => setDrawerOpen(false)}
            snapshot={snapshot}
            localPlayerId={localPlayerId!}
            send={send}
            voiceMode={voiceMode}
            onVoiceModeChange={handleVoiceModeChange}
            voiceVolume={voiceVolume}
            onVoiceVolumeChange={handleVoiceVolumeChange}
            sfxVolume={sfxVolume}
            onSfxVolumeChange={handleSfxVolumeChange}
            cameraMode={cameraMode}
            onCameraModeChange={handleCameraModeChange}
            bloodEnabled={bloodEnabled}
            onBloodEnabledChange={handleBloodEnabledChange}
            micError={micError}
          />
        </>
      )}
    </div>
  );
}
