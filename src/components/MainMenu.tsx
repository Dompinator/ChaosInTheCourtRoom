import React, { useEffect, useState } from 'react';
import { RefreshCw, Users } from 'lucide-react';
import { NetworkClient } from '../game/networkClient';
import type { LobbySummary } from '../game/types';

interface MainMenuProps {
  connectionState: 'connecting' | 'connected' | 'disconnected';
  errorMessage: string | null;
  onCreateLobby: (playerName: string, roomName: string) => void;
  onJoinLobby: (playerName: string, roomCode: string) => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  connectionState,
  errorMessage,
  onCreateLobby,
  onJoinLobby,
}) => {
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem('cc_player_name') || '';
    } catch {
      return '';
    }
  });
  const [roomName, setRoomName] = useState('');
  const [joinCode, setJoinCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase();
  });
  const [tab, setTab] = useState<'host' | 'join'>(() =>
    new URLSearchParams(window.location.search).get('room') ? 'join' : 'host'
  );
  const [lobbies, setLobbies] = useState<LobbySummary[]>([]);
  const [loadingLobbies, setLoadingLobbies] = useState(false);
  const [staticHost, setStaticHost] = useState(false);

  const refreshLobbies = async () => {
    setLoadingLobbies(true);
    const result = await NetworkClient.fetchLobbies();
    setLobbies(result.lobbies);
    setStaticHost(result.staticHost);
    setLoadingLobbies(false);
  };

  useEffect(() => {
    refreshLobbies();
    const t = window.setInterval(refreshLobbies, 8000);
    return () => window.clearInterval(t);
  }, []);

  const persistName = (val: string) => {
    setPlayerName(val);
    try {
      localStorage.setItem('cc_player_name', val);
    } catch {
      // ignore storage errors
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = playerName.trim() || `Citizen ${Math.floor(Math.random() * 900 + 100)}`;
    persistName(clean);
    onCreateLobby(clean, roomName.trim() || `${clean}’s Courtroom`);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    const clean = playerName.trim() || `Citizen ${Math.floor(Math.random() * 900 + 100)}`;
    persistName(clean);
    onJoinLobby(clean, joinCode.trim().toUpperCase());
  };

  const quickJoin = (code: string) => {
    const clean = playerName.trim() || `Citizen ${Math.floor(Math.random() * 900 + 100)}`;
    persistName(clean);
    onJoinLobby(clean, code);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-center px-6 py-8 pointer-events-none">
      {/* Subtle center vignette scrim so text reads crisply over the live sunlit 3D courtroom */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(16,11,8,0.68) 0%, rgba(16,11,8,0.38) 55%, rgba(16,11,8,0.66) 100%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[460px] pointer-events-auto">
        <div className="text-center mb-7">
          <h1
            className="font-display text-5xl font-bold tracking-tight text-[#f5efe4]"
            style={{ textWrap: 'balance', textShadow: '0 4px 22px rgba(0,0,0,0.6)' }}
          >
            Chaotic Courtroom
          </h1>
          <p className="mt-2.5 text-sm text-[#d9cebe]">
            Persistent multiplayer sandbox · No rounds · Positional voice chat
          </p>
        </div>

        <div
          className="rounded-xl border border-[#e6d6bc]/18 p-6 shadow-2xl"
          style={{ backgroundColor: 'rgba(20, 15, 12, 0.92)' }}
        >
          {/* Shared Player Name input */}
          <div className="mb-5">
            <label htmlFor="player-name" className="block text-xs font-medium text-[#cbbca6] mb-1.5">
              Your name
            </label>
            <input
              id="player-name"
              type="text"
              maxLength={24}
              value={playerName}
              onChange={(e) => persistName(e.target.value)}
              placeholder="e.g. Honest Abe"
              className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3.5 py-2.5 text-sm text-[#f5efe4] placeholder-[#827565] focus:outline-none focus:border-[#d4a24c]"
            />
          </div>

          {/* Host / Join segmented tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#120d0a] mb-5">
            <button
              type="button"
              onClick={() => setTab('host')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'host'
                  ? 'bg-[#d4a24c] text-[#17110c]'
                  : 'text-[#bfb19c] hover:text-[#f5efe4]'
              }`}
            >
              Host lobby
            </button>
            <button
              type="button"
              onClick={() => setTab('join')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'join'
                  ? 'bg-[#d4a24c] text-[#17110c]'
                  : 'text-[#bfb19c] hover:text-[#f5efe4]'
              }`}
            >
              Join lobby
            </button>
          </div>

          {tab === 'host' ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label htmlFor="room-name" className="block text-xs font-medium text-[#cbbca6] mb-1.5">
                  Courtroom name (optional)
                </label>
                <input
                  id="room-name"
                  type="text"
                  maxLength={36}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Sandwich Appeals Tribunal"
                  className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3.5 py-2.5 text-sm text-[#f5efe4] placeholder-[#827565] focus:outline-none focus:border-[#d4a24c]"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-[#d4a24c] hover:bg-[#e1b35f] text-[#16100b] font-semibold text-sm py-2.5 px-5 transition-colors cursor-pointer whitespace-nowrap"
              >
                Open courtroom
              </button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <label htmlFor="join-code" className="block text-xs font-medium text-[#cbbca6] mb-1.5">
                  Room code
                </label>
                <input
                  id="join-code"
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="GAVEL"
                  className="w-full rounded-lg border border-[#e6d6bc]/20 bg-[#120d0a] px-3.5 py-2.5 text-sm font-mono-tabular uppercase tracking-widest text-[#f5efe4] placeholder-[#827565] focus:outline-none focus:border-[#d4a24c]"
                />
              </div>
              <button
                type="submit"
                disabled={!joinCode.trim()}
                className="w-full rounded-lg bg-[#d4a24c] hover:bg-[#e1b35f] disabled:opacity-45 text-[#16100b] font-semibold text-sm py-2.5 px-5 transition-colors cursor-pointer whitespace-nowrap"
              >
                Enter courtroom
              </button>
            </form>
          )}

          {errorMessage && (
            <p className="mt-4 text-xs text-[#f08b7d]" role="alert">
              {errorMessage}
            </p>
          )}

          {/* Active public lobbies (or P2P invite hint on static hosts like GitHub Pages) */}
          <div className="mt-6 pt-5 border-t border-[#e6d6bc]/12">
            {staticHost ? (
              <p className="text-xs text-[#a99b88] leading-relaxed">
                Running in direct peer-to-peer mode. Host a courtroom and share your 5-letter code
                or invite link — friends can join and leave anytime with no account needed.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-medium text-[#cbbca6]">Active courtrooms</span>
                  <button
                    type="button"
                    onClick={refreshLobbies}
                    className="inline-flex items-center gap-1.5 text-xs text-[#b5a898] hover:text-[#f5efe4] transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingLobbies ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
                {lobbies.length === 0 ? (
                  <p className="text-xs text-[#9c8e7c]">
                    No open rooms right now. Host one above and share the code.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-36 overflow-y-auto court-scroll pr-1">
                    {lobbies.map((room) => (
                      <button
                        key={room.roomCode}
                        type="button"
                        onClick={() => quickJoin(room.roomCode)}
                        className="w-full flex items-center justify-between gap-3 rounded-lg border border-[#e6d6bc]/12 hover:border-[#d4a24c]/60 bg-[#15100c] px-3 py-2 text-left transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#f5efe4] truncate">
                            {room.roomName}
                          </div>
                          <div className="text-[11px] text-[#a99b88] font-mono-tabular truncate">
                            {room.roomCode}
                            {room.activeCase ? ` · ${room.activeCase}` : ' · Open floor'}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs text-[#d4a24c] font-mono-tabular shrink-0">
                          <Users className="w-3.5 h-3.5" />
                          {room.playerCount}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-[#b8aa97]">
          WASD move · Drag mouse look · E sit/grab · F throw · Q knock furniture · O object
          {connectionState === 'disconnected' ? ' · Reconnecting…' : ''}
        </p>
      </div>
    </div>
  );
};
