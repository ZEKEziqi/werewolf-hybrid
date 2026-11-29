export type Role = "WOLF" | "VILLAGER" | "SEER" | "WITCH" | "HUNTER";

export type Faction = "GOOD" | "WOLF";

export type GamePhase =
  | "LOBBY"
  | "NIGHT_WOLF"
  | "NIGHT_WITCH"
  | "HUNTER_NIGHT_SHOT"
  | "FIRST_NIGHT_LAST_WORDS"
  | "DAY_SPEAKING"
  | "VOTE_MAIN"
  | "PK_SPEAKING"
  | "VOTE_PK"
  | "EXILE_LAST_WORDS"
  | "HUNTER_EXILE_SHOT"
  | "GAME_OVER";

export type DeathReason =
  | "WOLF_KILL"
  | "WITCH_POISON"
  | "EXILE"
  | "HUNTER_SHOT"
  | "SELF_DESTRUCT";

export type EventVisibility = "PUBLIC" | "WOLF" | "PRIVATE" | "GM_ONLY";

export type GameEventType =
  | "SYSTEM"
  | "WOLF_CHAT"
  | "NIGHT_ACTION"
  | "DEATH_ANNOUNCE"
  | "SPEECH"
  | "LAST_WORDS"
  | "SELF_DESTRUCT"
  | "VOTE"
  | "HUNTER_SHOT"
  | "GAME_OVER";

export interface PersonaProfile {
  id: string;
  name: string;
  title: string;
  tagline: string;
  stylePrompt: string;
  speechSpeedCps: number; // simulated human chars per second in anonymous mode
  aggression: number; // 0..1
  verbosity: "terse" | "balanced" | "expressive";
}

export interface BYOKConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface RoomConfig {
  anonymousMode: boolean;
  nightFloorSeconds: number; // default 14..18s anti-timing leak
  wolfChatSeconds: number; // default 35s
  witchSeconds: number; // default 20s
  speakSeconds: number; // default 75s
  pkSpeakSeconds: number; // default 45s
  voteSeconds: number; // default 20s
  lastWordsSeconds: number; // default 60s
  hunterSeconds: number; // default 20s
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  anonymousMode: false,
  nightFloorSeconds: 14,
  wolfChatSeconds: 35,
  witchSeconds: 20,
  speakSeconds: 75,
  pkSpeakSeconds: 45,
  voteSeconds: 20,
  lastWordsSeconds: 60,
  hunterSeconds: 20,
};

export interface SeatInternal {
  seatNo: number; // 1..9
  occupied: boolean;
  isAI: boolean;
  sessionId: string | null; // human session token
  socketId: string | null;
  connected: boolean;
  aiTakeover: boolean; // human temporarily controlled by AI
  nickname: string;
  anonymousAlias: string;
  personaId: string | null;
  personaName: string | null;
  modelName: string | null;
  role: Role | null;
  alive: boolean;
  deathDay: number | null;
  deathReason: DeathReason | null;
  // Role private state
  witchAntidoteUsed: boolean;
  witchPoisonUsed: boolean;
  hunterCanShoot: boolean;
  seerChecks: Array<{ day: number; targetSeat: number; isWolf: boolean }>;
  // AI private belief memory
  beliefState: Record<string, string>;
}

export interface VoteRecord {
  day: number;
  round: "MAIN" | "PK";
  candidates: number[]; // PK candidates or all alive
  ballots: Record<number, number | null>; // voterSeat -> targetSeat (null = abstain)
  tally: Record<number, number>; // targetSeat -> count
  outcome: "EXILED" | "TIE_PK" | "PEACE_DAY";
  exiledSeat: number | null;
}

export interface DayDeathSummary {
  day: number;
  phase: "NIGHT" | "DAY";
  deadSeats: number[]; // publicly announced dead seats (no cause leaked for night)
  selfDestructSeat?: number;
  exiledSeat?: number;
  hunterShotSeat?: number;
}

export interface PublicLedger {
  deaths: DayDeathSummary[];
  votes: VoteRecord[];
  selfDestructs: Array<{ day: number; seatNo: number }>;
}

export interface GameEventRecord {
  seq: number;
  day: number;
  phase: GamePhase;
  type: GameEventType;
  actorSeat: number | null;
  targetSeat: number | null;
  visibility: EventVisibility;
  visibleToSeats?: number[]; // for PRIVATE events
  publicText: string;
  innerThought?: string;
  beliefUpdate?: Record<string, string>;
  meta?: Record<string, unknown>;
  createdAt: number;
  // Reserved for future TTS/STT extension
  audioUrl?: string;
}

export interface NightState {
  startedAt: number;
  minEndAt: number; // anti-timing leak floor timestamp
  wolfVotes: Record<number, number | null>; // wolfSeat -> targetSeat (null = empty knife)
  wolfTargetLocked: number | null | undefined; // undefined = not resolved yet, null = empty knife
  seerCheckedSeat: number | null;
  seerSubmitted: boolean;
  witchActionDone: boolean;
  witchSaved: boolean;
  witchPoisonTarget: number | null;
}

export interface AuthoritativeGameState {
  matchId: string | null;
  roomCode: string;
  hostSessionId: string;
  config: RoomConfig;
  phase: GamePhase;
  day: number;
  phaseDeadlineAt: number | null;
  seats: SeatInternal[]; // length 9, index 0..8 -> seatNo 1..9
  night: NightState | null;
  // Speaking / Last Words queues
  speakingQueue: number[];
  currentSpeakerIndex: number;
  lastWordsQueue: number[];
  currentLastWordsIndex: number;
  // Voting
  voteBallots: Record<number, number | null>;
  pkCandidates: number[];
  eligibleVoters: number[];
  // Hunter pending context
  pendingHunterSeat: number | null;
  pendingHunterContext: "NIGHT" | "EXILE" | null;
  pendingNightDeathsForLastWords: number[];
  // Ledger & Events
  ledger: PublicLedger;
  events: GameEventRecord[];
  seqCounter: number;
  // Result
  winner: Faction | null;
  winReason: string | null;
  // Spectator fast-forward control (active only when zero alive humans remain)
  speedMultiplier: 1 | 2 | 5;
  typingSeat: number | null;
}

// ============================================================
// Projected (Sanitized) Client Views — STRICT PHYSICAL ISOLATION
// ============================================================

export interface ProjectedSeat {
  seatNo: number;
  occupied: boolean;
  displayName: string;
  isMe: boolean;
  isHost: boolean;
  alive: boolean;
  deathDay: number | null;
  connected: boolean;
  // Redacted in anonymous mode during active match!
  isAI?: boolean;
  aiTakeover?: boolean;
  personaId?: string | null;
  personaName?: string | null;
  modelName?: string | null;
  // Only visible if: own seat, fellow wolf, godView, or GAME_OVER
  role?: Role | null;
  deathReason?: DeathReason | null;
  hasVoted?: boolean;
  isSpeaking?: boolean;
  isTyping?: boolean;
}

export interface ProjectedPrivateInfo {
  mySeatNo: number | null;
  myRole: Role | null;
  wolfTeammates: number[]; // only if wolf or godView
  seerChecks: Array<{ day: number; targetSeat: number; isWolf: boolean }>;
  witchInfo: {
    antidoteAvailable: boolean;
    poisonAvailable: boolean;
    canSelfSaveTonight: boolean;
    tonightWolfTarget: number | null; // null if antidote already used or empty knife
  } | null;
  hunterCanShoot: boolean;
  wolfNightVotes: Record<number, number | null> | null;
  myVoteTarget: number | null | undefined;
}

export interface ProjectedEvent {
  seq: number;
  day: number;
  phase: GamePhase;
  type: GameEventType;
  actorSeat: number | null;
  targetSeat: number | null;
  visibility: EventVisibility;
  publicText: string;
  // ONLY exposed in godView or GAME_OVER
  innerThought?: string;
  beliefUpdate?: Record<string, string>;
  meta?: Record<string, unknown>;
  createdAt: number;
  audioUrl?: string;
}

export interface ProjectedGameState {
  matchId: string | null;
  roomCode: string;
  phase: GamePhase;
  day: number;
  config: RoomConfig;
  hasCustomModel: boolean;
  customModelLabel: string | null;
  phaseDeadlineAt: number | null;
  serverNow: number;
  seats: ProjectedSeat[];
  me: ProjectedPrivateInfo;
  currentSpeakerSeat: number | null;
  speakingQueue: number[];
  pkCandidates: number[];
  eligibleVoters: number[];
  pendingHunterSeat: number | null;
  ledger: PublicLedger;
  events: ProjectedEvent[];
  winner: Faction | null;
  winReason: string | null;
  // Spectator controls
  canToggleGodView: boolean; // true ONLY when zero alive humans remain or GAME_OVER
  godViewActive: boolean;
  speedMultiplier: 1 | 2 | 5;
  typingSeat: number | null;
}

export const ROLE_LABELS: Record<Role, string> = {
  WOLF: "狼人",
  VILLAGER: "平民",
  SEER: "预言家",
  WITCH: "女巫",
  HUNTER: "猎人",
};

export const PHASE_LABELS: Record<GamePhase, string> = {
  LOBBY: "房间准备",
  NIGHT_WOLF: "黑夜 · 狼人行动",
  NIGHT_WITCH: "黑夜 · 女巫行动",
  HUNTER_NIGHT_SHOT: "天亮 · 猎人开枪",
  FIRST_NIGHT_LAST_WORDS: "首夜遗言",
  DAY_SPEAKING: "白天发言",
  VOTE_MAIN: "放逐投票",
  PK_SPEAKING: "平票 PK 发言",
  VOTE_PK: "平票二次投票",
  EXILE_LAST_WORDS: "放逐遗言",
  HUNTER_EXILE_SHOT: "猎人翻牌开枪",
  GAME_OVER: "对局结束",
};

export const DEATH_REASON_LABELS: Record<DeathReason, string> = {
  WOLF_KILL: "狼人袭击",
  WITCH_POISON: "女巫毒杀",
  EXILE: "投票放逐",
  HUNTER_SHOT: "猎人枪杀",
  SELF_DESTRUCT: "狼人自爆",
};
