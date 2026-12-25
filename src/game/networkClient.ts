import { Peer, type DataConnection } from 'peerjs';
import { BrowserRoomSimulation } from './roomSimulation';
import type { ClientMessage, LobbySummary, ServerMessage } from './types';

export type ConnectionState = 'connecting' | 'connected' | 'disconnected';
export type TransportMode = 'ws' | 'p2p';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'chaotic-courtroom-v1-';

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Dual-transport real multiplayer client:
 * - Uses Express + WebSocket server when `/api/health` is available (AI Studio / Node hosts)
 * - Automatically switches to PeerJS WebRTC P2P host/client rooms on static hosts like GitHub Pages
 * Zero accounts or logins required in either mode.
 */
export class NetworkClient {
  private onMessage: (msg: ServerMessage) => void;
  private onStatus: (status: ConnectionState) => void;
  private mode: TransportMode = 'ws';
  private probeDone = false;
  private probePromise: Promise<TransportMode> | null = null;

  // WebSocket state
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pending: ClientMessage[] = [];
  private closedByUser = false;

  // PeerJS P2P state (for GitHub Pages static hosting)
  private peer: Peer | null = null;
  private hostSim: BrowserRoomSimulation | null = null;
  private hostConns = new Map<string, DataConnection>();
  private clientConn: DataConnection | null = null;
  private localPeerId = 'host';

  constructor(
    onMessage: (msg: ServerMessage) => void,
    onStatus: (status: ConnectionState) => void
  ) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
  }

  public getTransportMode(): TransportMode {
    return this.mode;
  }

  public async detectMode(): Promise<TransportMode> {
    if (this.probeDone) return this.mode;
    if (this.probePromise) return this.probePromise;
    this.probePromise = (async () => {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 1400);
        const res = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' });
        window.clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as { ok?: boolean };
          if (data && data.ok === true) {
            this.mode = 'ws';
            this.probeDone = true;
            return 'ws';
          }
        }
      } catch {
        // Static host (e.g. GitHub Pages) — no Node backend available
      }
      this.mode = 'p2p';
      this.probeDone = true;
      return 'p2p';
    })();
    return this.probePromise;
  }

  public connect(): void {
    this.closedByUser = false;
    this.detectMode().then((mode) => {
      if (this.closedByUser) return;
      if (mode === 'ws') {
        this.connectWebSocket();
      } else {
        // P2P connects lazily when user creates or joins a room
        this.onStatus('connected');
      }
    });
  }

  private connectWebSocket(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    this.onStatus('connecting');

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.onStatus('connected');
      while (this.pending.length > 0) {
        const msg = this.pending.shift()!;
        ws.send(JSON.stringify(msg));
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerMessage;
        this.onMessage(msg);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      this.ws = null;
      this.onStatus('disconnected');
      if (!this.closedByUser && this.mode === 'ws') {
        this.reconnectTimer = window.setTimeout(() => this.connectWebSocket(), 1800);
      }
    };

    ws.onerror = () => {
      // handled in onclose
    };
  }

  public send(msg: ClientMessage): void {
    if (!this.probeDone) {
      this.pending.push(msg);
      this.detectMode().then((mode) => {
        if (mode === 'ws') {
          this.connectWebSocket();
        } else {
          const queued = [...this.pending];
          this.pending = [];
          queued.forEach((m) => this.sendP2P(m));
        }
      });
      return;
    }

    if (this.mode === 'ws') {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(msg));
      } else if (msg.type === 'room:create' || msg.type === 'room:join') {
        this.pending.push(msg);
        this.connectWebSocket();
      }
    } else {
      this.sendP2P(msg);
    }
  }

  private sendP2P(msg: ClientMessage): void {
    if (msg.type === 'room:create') {
      this.cleanupP2P();
      this.hostP2PRoom(msg.roomName || '', msg.playerName);
      return;
    }
    if (msg.type === 'room:join') {
      this.cleanupP2P();
      this.joinP2PRoom(msg.roomCode.toUpperCase().trim(), msg.playerName);
      return;
    }
    if (msg.type === 'room:leave') {
      this.cleanupP2P();
      this.onStatus('connected');
      return;
    }

    if (this.hostSim) {
      this.hostSim.handleMessage(this.localPeerId, msg);
    } else if (this.clientConn && this.clientConn.open) {
      this.clientConn.send(msg);
    }
  }

  private hostP2PRoom(roomName: string, playerName: string): void {
    this.onStatus('connecting');
    const code = generateRoomCode();
    const peerId = `${PEER_PREFIX}${code}`;
    const peer = new Peer(peerId, {
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    });
    this.peer = peer;
    this.localPeerId = 'host';

    peer.on('open', () => {
      this.onStatus('connected');
      this.hostSim = new BrowserRoomSimulation(code, roomName, {
        sendTo: (targetId, srvMsg) => {
          if (targetId === this.localPeerId) {
            this.onMessage(srvMsg);
          } else {
            const conn = this.hostConns.get(targetId);
            if (conn && conn.open) conn.send(srvMsg);
          }
        },
        broadcast: (srvMsg) => {
          this.onMessage(srvMsg);
          for (const conn of this.hostConns.values()) {
            if (conn.open) conn.send(srvMsg);
          }
        },
        broadcastExcept: (excludeId, srvMsg) => {
          if (excludeId !== this.localPeerId) this.onMessage(srvMsg);
          for (const [cid, conn] of this.hostConns.entries()) {
            if (cid !== excludeId && conn.open) conn.send(srvMsg);
          }
        },
      });
      this.hostSim.addPlayer(this.localPeerId, playerName);
    });

    peer.on('connection', (conn) => {
      const clientId = conn.peer;
      this.hostConns.set(clientId, conn);

      conn.on('data', (data) => {
        const msg = data as ClientMessage;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'room:join') {
          this.hostSim?.addPlayer(clientId, msg.playerName);
        } else if (msg.type === 'room:leave') {
          this.hostSim?.removePlayer(clientId);
          this.hostConns.delete(clientId);
          conn.close();
        } else {
          this.hostSim?.handleMessage(clientId, msg);
        }
      });

      conn.on('close', () => {
        this.hostSim?.removePlayer(clientId);
        this.hostConns.delete(clientId);
      });
      conn.on('error', () => {
        this.hostSim?.removePlayer(clientId);
        this.hostConns.delete(clientId);
      });
    });

    peer.on('error', (err) => {
      this.onStatus('disconnected');
      this.onMessage({
        type: 'error',
        message: err.message || 'Could not open peer-to-peer courtroom.',
      });
    });
  }

  private joinP2PRoom(roomCode: string, playerName: string): void {
    this.onStatus('connecting');
    const hostPeerId = `${PEER_PREFIX}${roomCode}`;
    const peer = new Peer({
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    });
    this.peer = peer;

    peer.on('open', (myId) => {
      this.localPeerId = myId;
      const conn = peer.connect(hostPeerId, { reliable: true });
      this.clientConn = conn;

      conn.on('open', () => {
        this.onStatus('connected');
        conn.send({ type: 'room:join', roomCode, playerName } satisfies ClientMessage);
      });

      conn.on('data', (data) => {
        const msg = data as ServerMessage;
        if (msg && typeof msg === 'object' && 'type' in msg) {
          this.onMessage(msg);
        }
      });

      conn.on('close', () => {
        this.onStatus('disconnected');
        this.onMessage({
          type: 'error',
          message: 'Disconnected from the host courtroom.',
        });
      });

      conn.on('error', () => {
        this.onStatus('disconnected');
        this.onMessage({
          type: 'error',
          message: `Could not connect to courtroom "${roomCode}".`,
        });
      });
    });

    peer.on('error', () => {
      this.onStatus('disconnected');
      this.onMessage({
        type: 'error',
        message: `No open courtroom found for code "${roomCode}".`,
      });
    });
  }

  private cleanupP2P(): void {
    if (this.hostSim) {
      this.hostSim.dispose();
      this.hostSim = null;
    }
    for (const c of this.hostConns.values()) {
      try { c.close(); } catch { /* ignore */ }
    }
    this.hostConns.clear();
    if (this.clientConn) {
      try { this.clientConn.close(); } catch { /* ignore */ }
      this.clientConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
  }

  public static async fetchLobbies(): Promise<{ lobbies: LobbySummary[]; staticHost: boolean }> {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1400);
      const res = await fetch('/api/lobbies', { signal: controller.signal, cache: 'no-store' });
      window.clearTimeout(timer);
      if (!res.ok) return { lobbies: [], staticHost: true };
      const data = (await res.json()) as { lobbies?: LobbySummary[] };
      return {
        lobbies: Array.isArray(data.lobbies) ? data.lobbies : [],
        staticHost: false,
      };
    } catch {
      return { lobbies: [], staticHost: true };
    }
  }

  public dispose(): void {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.cleanupP2P();
  }
}
