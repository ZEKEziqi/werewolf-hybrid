import type { BYOKConfig, ProjectedGameState, RoomConfig } from "./game";

export interface CreateRoomPayload {
  nickname: string;
  sessionId: string;
  mode: "SOLO_AI" | "MULTIPLAYER";
  anonymousMode?: boolean;
  byok?: BYOKConfig | null;
}

export interface JoinRoomPayload {
  roomCode: string;
  nickname: string;
  sessionId: string;
}

export interface ConfigureSeatPayload {
  roomCode: string;
  sessionId: string;
  seatNo: number;
  action: "SET_AI" | "CLEAR_SEAT" | "TAKE_SEAT";
  personaId?: string;
}

export interface UpdateRoomSettingsPayload {
  roomCode: string;
  sessionId: string;
  config?: Partial<RoomConfig>;
  byok?: BYOKConfig | null;
  clearByok?: boolean;
}

export interface WolfNightChatPayload {
  roomCode: string;
  sessionId: string;
  text: string;
}

export interface WolfKillVotePayload {
  roomCode: string;
  sessionId: string;
  targetSeat: number | null; // null = empty knife
}

export interface SeerCheckPayload {
  roomCode: string;
  sessionId: string;
  targetSeat: number;
}

export interface WitchActionPayload {
  roomCode: string;
  sessionId: string;
  action: "NONE" | "SAVE" | "POISON";
  targetSeat?: number;
}

export interface SpeakPayload {
  roomCode: string;
  sessionId: string;
  text: string;
  finishTurn: boolean;
}

export interface VotePayload {
  roomCode: string;
  sessionId: string;
  targetSeat: number | null; // null = abstain
}

export interface HunterShootPayload {
  roomCode: string;
  sessionId: string;
  targetSeat: number | null; // null = hold fire
}

export interface SelfDestructPayload {
  roomCode: string;
  sessionId: string;
  finalWords?: string;
}

export interface SpectatorControlPayload {
  roomCode: string;
  sessionId: string;
  godView?: boolean;
  speedMultiplier?: 1 | 2 | 5;
  skipToEnd?: boolean;
}

export interface ClientToServerEvents {
  "room:create": (
    payload: CreateRoomPayload,
    cb: (res: { ok: boolean; roomCode?: string; error?: string }) => void
  ) => void;
  "room:join": (
    payload: JoinRoomPayload,
    cb: (res: { ok: boolean; roomCode?: string; error?: string }) => void
  ) => void;
  "room:configureSeat": (
    payload: ConfigureSeatPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "room:fillAI": (
    payload: { roomCode: string; sessionId: string },
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "room:updateSettings": (
    payload: UpdateRoomSettingsPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "room:start": (
    payload: { roomCode: string; sessionId: string },
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "room:reclaimControl": (
    payload: { roomCode: string; sessionId: string },
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:wolfChat": (
    payload: WolfNightChatPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:wolfKill": (
    payload: WolfKillVotePayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:seerCheck": (
    payload: SeerCheckPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:witchAction": (
    payload: WitchActionPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:speak": (
    payload: SpeakPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:vote": (
    payload: VotePayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:hunterShoot": (
    payload: HunterShootPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:selfDestruct": (
    payload: SelfDestructPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
  "game:spectatorControl": (
    payload: SpectatorControlPayload,
    cb?: (res: { ok: boolean; error?: string }) => void
  ) => void;
}

export interface ServerToClientEvents {
  "room:state": (state: ProjectedGameState) => void;
  "room:toast": (payload: { type: "info" | "warn" | "error" | "success"; message: string }) => void;
  "game:streamChunk": (payload: {
    seatNo: number;
    chunk: string;
    done: boolean;
  }) => void;
}
