import { ANONYMOUS_ALIASES, getPersonaById, PERSONAS } from "@/shared/personas";
import {
  DEFAULT_ROOM_CONFIG,
  ROLE_LABELS,
  type AuthoritativeGameState,
  type EventVisibility,
  type Faction,
  type GameEventRecord,
  type GameEventType,
  type Role,
  type RoomConfig,
  type SeatInternal,
  type VoteRecord,
} from "@/shared/types/game";

const STANDARD_9P_ROLES: Role[] = [
  "WOLF",
  "WOLF",
  "WOLF",
  "VILLAGER",
  "VILLAGER",
  "VILLAGER",
  "SEER",
  "WITCH",
  "HUNTER",
];

const GOD_ROLES = new Set<Role>(["SEER", "WITCH", "HUNTER"]);

export type RngFn = () => number;

function shuffle<T>(items: T[], rng: RngFn = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createRoomState(
  roomCode: string,
  hostSessionId: string,
  hostNickname: string,
  partialConfig?: Partial<RoomConfig>,
  rng: RngFn = Math.random
): AuthoritativeGameState {
  const aliases = shuffle(ANONYMOUS_ALIASES, rng).slice(0, 9);
  const config: RoomConfig = { ...DEFAULT_ROOM_CONFIG, ...partialConfig };

  const seats: SeatInternal[] = Array.from({ length: 9 }, (_, idx) => {
    const seatNo = idx + 1;
    const isHostSeat = seatNo === 1;
    return {
      seatNo,
      occupied: isHostSeat,
      isAI: false,
      sessionId: isHostSeat ? hostSessionId : null,
      socketId: null,
      connected: isHostSeat,
      aiTakeover: false,
      nickname: isHostSeat ? hostNickname.trim() || "房主" : "",
      anonymousAlias: aliases[idx],
      personaId: null,
      personaName: null,
      modelName: null,
      role: null,
      alive: true,
      deathDay: null,
      deathReason: null,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      hunterCanShoot: false,
      seerChecks: [],
      beliefState: {},
    };
  });

  return {
    matchId: null,
    roomCode,
    hostSessionId,
    config,
    phase: "LOBBY",
    day: 0,
    phaseDeadlineAt: null,
    seats,
    night: null,
    speakingQueue: [],
    currentSpeakerIndex: 0,
    lastWordsQueue: [],
    currentLastWordsIndex: 0,
    voteBallots: {},
    pkCandidates: [],
    eligibleVoters: [],
    pendingHunterSeat: null,
    pendingHunterContext: null,
    pendingNightDeathsForLastWords: [],
    ledger: {
      deaths: [],
      votes: [],
      selfDestructs: [],
    },
    events: [],
    seqCounter: 0,
    winner: null,
    winReason: null,
    speedMultiplier: 1,
    typingSeat: null,
  };
}

export function appendEvent(
  state: AuthoritativeGameState,
  params: {
    type: GameEventType;
    actorSeat?: number | null;
    targetSeat?: number | null;
    visibility: EventVisibility;
    visibleToSeats?: number[];
    publicText: string;
    innerThought?: string;
    beliefUpdate?: Record<string, string>;
    meta?: Record<string, unknown>;
    now?: number;
  }
): GameEventRecord {
  state.seqCounter += 1;
  const ev: GameEventRecord = {
    seq: state.seqCounter,
    day: state.day,
    phase: state.phase,
    type: params.type,
    actorSeat: params.actorSeat ?? null,
    targetSeat: params.targetSeat ?? null,
    visibility: params.visibility,
    visibleToSeats: params.visibleToSeats,
    publicText: params.publicText,
    innerThought: params.innerThought,
    beliefUpdate: params.beliefUpdate,
    meta: params.meta,
    createdAt: params.now ?? Date.now(),
  };
  state.events.push(ev);
  return ev;
}

export function getSeat(
  state: AuthoritativeGameState,
  seatNo: number
): SeatInternal {
  const seat = state.seats[seatNo - 1];
  if (!seat) {
    throw new Error(`无效座位号: ${seatNo}`);
  }
  return seat;
}

export function fillEmptySeatsWithAI(
  state: AuthoritativeGameState,
  modelLabel: string,
  rng: RngFn = Math.random
): void {
  if (state.phase !== "LOBBY") return;
  const personaPool = shuffle(PERSONAS, rng);
  let pIdx = 0;
  for (const seat of state.seats) {
    if (!seat.occupied) {
      const persona = personaPool[pIdx % personaPool.length];
      pIdx += 1;
      seat.occupied = true;
      seat.isAI = true;
      seat.sessionId = null;
      seat.socketId = null;
      seat.connected = true;
      seat.aiTakeover = false;
      seat.personaId = persona.id;
      seat.personaName = persona.name;
      seat.modelName = modelLabel;
      seat.nickname = `${persona.title}·${seat.seatNo}号`;
    }
  }
}

export function setSeatAI(
  state: AuthoritativeGameState,
  seatNo: number,
  personaId: string | undefined,
  modelLabel: string
): void {
  if (state.phase !== "LOBBY") throw new Error("对局已开始，无法调整座位");
  const seat = getSeat(state, seatNo);
  if (seat.occupied && !seat.isAI && seat.sessionId === state.hostSessionId) {
    throw new Error("房主请先换到其他座位，再将此位设为 AI");
  }
  const persona = getPersonaById(personaId ?? PERSONAS[(seatNo - 1) % PERSONAS.length].id);
  seat.occupied = true;
  seat.isAI = true;
  seat.sessionId = null;
  seat.socketId = null;
  seat.connected = true;
  seat.aiTakeover = false;
  seat.personaId = persona.id;
  seat.personaName = persona.name;
  seat.modelName = modelLabel;
  seat.nickname = `${persona.title}·${seat.seatNo}号`;
}

export function clearSeat(state: AuthoritativeGameState, seatNo: number): void {
  if (state.phase !== "LOBBY") throw new Error("对局已开始，无法清空座位");
  const seat = getSeat(state, seatNo);
  if (seat.occupied && !seat.isAI && seat.sessionId === state.hostSessionId) {
    throw new Error("不能移除房主自己");
  }
  seat.occupied = false;
  seat.isAI = false;
  seat.sessionId = null;
  seat.socketId = null;
  seat.connected = false;
  seat.aiTakeover = false;
  seat.personaId = null;
  seat.personaName = null;
  seat.modelName = null;
  seat.nickname = "";
}

export function seatHuman(
  state: AuthoritativeGameState,
  sessionId: string,
  nickname: string,
  targetSeatNo?: number
): SeatInternal {
  // Check if already seated
  const existing = state.seats.find((s) => s.occupied && !s.isAI && s.sessionId === sessionId);
  if (existing) {
    if (state.phase === "LOBBY" && targetSeatNo && targetSeatNo !== existing.seatNo) {
      const dest = getSeat(state, targetSeatNo);
      if (dest.occupied && !dest.isAI) {
        throw new Error("该座位已有真人玩家");
      }
      // Move human to target seat (clearing AI if present)
      dest.occupied = true;
      dest.isAI = false;
      dest.sessionId = sessionId;
      dest.socketId = existing.socketId;
      dest.connected = true;
      dest.aiTakeover = false;
      dest.nickname = nickname.trim() || existing.nickname;
      dest.personaId = null;
      dest.personaName = null;
      dest.modelName = null;

      existing.occupied = false;
      existing.isAI = false;
      existing.sessionId = null;
      existing.socketId = null;
      existing.connected = false;
      existing.nickname = "";
      return dest;
    }
    existing.connected = true;
    return existing;
  }

  if (state.phase !== "LOBBY") {
    throw new Error("对局已开始，仅已入座玩家可重连");
  }

  let seat: SeatInternal | undefined;
  if (targetSeatNo) {
    const candidate = getSeat(state, targetSeatNo);
    if (!candidate.occupied || candidate.isAI) {
      seat = candidate;
    } else {
      throw new Error("目标座位已有真人玩家");
    }
  } else {
    seat =
      state.seats.find((s) => !s.occupied) ??
      state.seats.find((s) => s.isAI);
  }

  if (!seat) {
    throw new Error("房间已满（9名真人）");
  }

  seat.occupied = true;
  seat.isAI = false;
  seat.sessionId = sessionId;
  seat.connected = true;
  seat.aiTakeover = false;
  seat.nickname = nickname.trim() || `玩家${seat.seatNo}`;
  seat.personaId = null;
  seat.personaName = null;
  seat.modelName = null;
  return seat;
}

export function startGame(
  state: AuthoritativeGameState,
  matchId: string,
  now = Date.now(),
  rng: RngFn = Math.random
): void {
  if (state.phase !== "LOBBY") {
    throw new Error("房间已处于对局状态");
  }
  const unoccupied = state.seats.filter((s) => !s.occupied);
  if (unoccupied.length > 0) {
    throw new Error(`还有 ${unoccupied.length} 个空位，请先一键补满 AI 或等待好友加入`);
  }

  const roles = shuffle(STANDARD_9P_ROLES, rng);
  state.matchId = matchId;
  state.day = 1;
  state.winner = null;
  state.winReason = null;
  state.ledger = { deaths: [], votes: [], selfDestructs: [] };
  state.events = [];
  state.seqCounter = 0;

  for (let i = 0; i < 9; i++) {
    const seat = state.seats[i];
    const role = roles[i];
    seat.role = role;
    seat.alive = true;
    seat.deathDay = null;
    seat.deathReason = null;
    seat.witchAntidoteUsed = false;
    seat.witchPoisonUsed = false;
    seat.hunterCanShoot = role === "HUNTER";
    seat.seerChecks = [];
    seat.beliefState = {};
  }

  enterNightWolf(state, now, rng);

  // Private role dealing events
  const wolfSeats = state.seats.filter((s) => s.role === "WOLF").map((s) => s.seatNo);
  for (const seat of state.seats) {
    const roleName = ROLE_LABELS[seat.role!];
    const extra =
      seat.role === "WOLF"
        ? ` 你的狼人队友是：${wolfSeats.map((n) => `${n}号`).join("、")}。`
        : "";
    appendEvent(state, {
      type: "SYSTEM",
      visibility: "PRIVATE",
      visibleToSeats: [seat.seatNo],
      publicText: `你的本局底牌是【${roleName}】。${extra}`,
      now,
    });
  }
}

export function enterNightWolf(
  state: AuthoritativeGameState,
  now = Date.now(),
  rng: RngFn = Math.random
): void {
  state.phase = "NIGHT_WOLF";
  state.typingSeat = null;
  state.speakingQueue = [];
  state.currentSpeakerIndex = 0;
  state.lastWordsQueue = [];
  state.currentLastWordsIndex = 0;
  state.voteBallots = {};
  state.pkCandidates = [];
  state.eligibleVoters = [];
  state.pendingHunterSeat = null;
  state.pendingHunterContext = null;
  state.pendingNightDeathsForLastWords = [];

  // Anti-timing-leak randomized floor (14..18s scaled by speedMultiplier)
  const floorSec = state.config.nightFloorSeconds + Math.floor(rng() * 5);
  const scaledFloorMs = Math.round((floorSec * 1000) / state.speedMultiplier);

  state.night = {
    startedAt: now,
    minEndAt: now + scaledFloorMs,
    wolfVotes: {},
    wolfTargetLocked: undefined,
    seerCheckedSeat: null,
    seerSubmitted: false,
    witchActionDone: false,
    witchSaved: false,
    witchPoisonTarget: null,
  };

  // If Seer is dead, mark seerSubmitted = true immediately
  const aliveSeer = state.seats.find((s) => s.role === "SEER" && s.alive);
  if (!aliveSeer) {
    state.night.seerSubmitted = true;
  }

  state.phaseDeadlineAt =
    now + Math.round((state.config.wolfChatSeconds * 1000) / state.speedMultiplier);

  appendEvent(state, {
    type: "SYSTEM",
    visibility: "PUBLIC",
    publicText: `🌙 天黑请闭眼，第 ${state.day} 夜降临。狼人请睁眼密谋落刀，预言家请查验。`,
    now,
  });
}

export function submitWolfChat(
  state: AuthoritativeGameState,
  seatNo: number,
  text: string,
  innerThought?: string,
  now = Date.now()
): void {
  if (state.phase !== "NIGHT_WOLF") {
    throw new Error("当前不是狼人夜间交流阶段");
  }
  const seat = getSeat(state, seatNo);
  if (!seat.alive || seat.role !== "WOLF") {
    throw new Error("只有存活狼人可在夜间频道发言");
  }
  const cleaned = text.trim();
  if (!cleaned) return;

  appendEvent(state, {
    type: "WOLF_CHAT",
    actorSeat: seatNo,
    visibility: "WOLF",
    publicText: cleaned,
    innerThought,
    now,
  });
}

export function submitWolfKillVote(
  state: AuthoritativeGameState,
  seatNo: number,
  targetSeat: number | null
): void {
  if (state.phase !== "NIGHT_WOLF" || !state.night) {
    throw new Error("当前不是狼人落刀阶段");
  }
  const seat = getSeat(state, seatNo);
  if (!seat.alive || seat.role !== "WOLF") {
    throw new Error("只有存活狼人可投票落刀");
  }
  if (targetSeat !== null) {
    const target = getSeat(state, targetSeat);
    if (!target.alive) {
      throw new Error("不能袭击已出局的玩家");
    }
  }
  state.night.wolfVotes[seatNo] = targetSeat;
}

export function submitSeerCheck(
  state: AuthoritativeGameState,
  seatNo: number,
  targetSeat: number,
  innerThought?: string,
  now = Date.now()
): { targetSeat: number; isWolf: boolean } {
  if (
    (state.phase !== "NIGHT_WOLF" && state.phase !== "NIGHT_WITCH") ||
    !state.night
  ) {
    throw new Error("当前不是预言家查验阶段");
  }
  const seat = getSeat(state, seatNo);
  if (!seat.alive || seat.role !== "SEER") {
    throw new Error("只有存活预言家可以查验");
  }
  if (state.night.seerSubmitted) {
    throw new Error("今晚已完成查验");
  }
  if (targetSeat === seatNo) {
    throw new Error("不能查验自己");
  }
  const target = getSeat(state, targetSeat);
  if (!target.alive) {
    throw new Error("不能查验已出局玩家");
  }

  const isWolf = target.role === "WOLF";
  state.night.seerCheckedSeat = targetSeat;
  state.night.seerSubmitted = true;
  seat.seerChecks.push({ day: state.day, targetSeat, isWolf });

  appendEvent(state, {
    type: "NIGHT_ACTION",
    actorSeat: seatNo,
    targetSeat,
    visibility: "PRIVATE",
    visibleToSeats: [seatNo],
    publicText: `🔮 查验结果：${targetSeat}号 是【${isWolf ? "狼人" : "好人"}】。`,
    innerThought,
    meta: { kind: "SEER_CHECK", isWolf },
    now,
  });

  return { targetSeat, isWolf };
}

export function lockWolfKillAndEnterWitch(
  state: AuthoritativeGameState,
  now = Date.now(),
  rng: RngFn = Math.random
): number | null {
  if (state.phase !== "NIGHT_WOLF" || !state.night) {
    throw new Error("当前不在狼人阶段");
  }

  const aliveWolves = state.seats.filter((s) => s.alive && s.role === "WOLF");
  const tally = new Map<number, number>();
  let emptyCount = 0;

  for (const w of aliveWolves) {
    if (Object.prototype.hasOwnProperty.call(state.night.wolfVotes, w.seatNo)) {
      const target = state.night.wolfVotes[w.seatNo];
      if (target === null) {
        emptyCount += 1;
      } else {
        tally.set(target, (tally.get(target) ?? 0) + 1);
      }
    }
  }

  let lockedTarget: number | null = null;
  if (tally.size > 0) {
    let maxVotes = 0;
    for (const c of tally.values()) {
      if (c > maxVotes) maxVotes = c;
    }
    if (maxVotes >= emptyCount) {
      const tied = [...tally.entries()]
        .filter(([, c]) => c === maxVotes)
        .map(([t]) => t);
      lockedTarget = tied[Math.floor(rng() * tied.length)];
    }
  }

  state.night.wolfTargetLocked = lockedTarget;

  appendEvent(state, {
    type: "NIGHT_ACTION",
    targetSeat: lockedTarget,
    visibility: "WOLF",
    publicText:
      lockedTarget !== null
        ? `🗡️ 狼队最终锁定袭击：${lockedTarget}号。`
        : `🗡️ 狼队今晚选择空刀。`,
    meta: { kind: "WOLF_LOCKED" },
    now,
  });

  state.phase = "NIGHT_WITCH";
  state.phaseDeadlineAt =
    now + Math.round((state.config.witchSeconds * 1000) / state.speedMultiplier);

  const aliveWitch = state.seats.find((s) => s.alive && s.role === "WITCH");
  if (!aliveWitch || (aliveWitch.witchAntidoteUsed && aliveWitch.witchPoisonUsed)) {
    state.night.witchActionDone = true;
  }

  return lockedTarget;
}

export function submitWitchAction(
  state: AuthoritativeGameState,
  seatNo: number,
  action: "NONE" | "SAVE" | "POISON",
  targetSeat?: number,
  innerThought?: string,
  now = Date.now()
): void {
  if (state.phase !== "NIGHT_WITCH" || !state.night) {
    throw new Error("当前不是女巫行动阶段");
  }
  const seat = getSeat(state, seatNo);
  if (!seat.alive || seat.role !== "WITCH") {
    throw new Error("只有存活女巫可使用药水");
  }
  if (state.night.witchActionDone) {
    throw new Error("今晚女巫已行动完毕");
  }

  if (action === "SAVE") {
    if (seat.witchAntidoteUsed) {
      throw new Error("解药已用完");
    }
    const knifeTarget = state.night.wolfTargetLocked;
    if (knifeTarget == null) {
      throw new Error("今晚无人被袭击，无法使用解药");
    }
    if (knifeTarget === seatNo && state.day > 1) {
      throw new Error("规则限制：女巫仅首夜可自救，第 2 夜起不可自救");
    }
    seat.witchAntidoteUsed = true;
    state.night.witchSaved = true;
    state.night.witchActionDone = true;

    appendEvent(state, {
      type: "NIGHT_ACTION",
      actorSeat: seatNo,
      targetSeat: knifeTarget,
      visibility: "PRIVATE",
      visibleToSeats: [seatNo],
      publicText: `🧪 你使用了解药，救下了 ${knifeTarget}号。`,
      innerThought,
      meta: { kind: "WITCH_SAVE" },
      now,
    });
    return;
  }

  if (action === "POISON") {
    if (seat.witchPoisonUsed) {
      throw new Error("毒药已用完");
    }
    if (state.night.witchSaved) {
      throw new Error("同一晚不能同时使用解药和毒药");
    }
    if (targetSeat == null) {
      throw new Error("请选择毒杀目标");
    }
    if (targetSeat === seatNo) {
      throw new Error("不能毒杀自己");
    }
    const target = getSeat(state, targetSeat);
    if (!target.alive) {
      throw new Error("不能毒杀已出局玩家");
    }

    seat.witchPoisonUsed = true;
    state.night.witchPoisonTarget = targetSeat;
    state.night.witchActionDone = true;

    appendEvent(state, {
      type: "NIGHT_ACTION",
      actorSeat: seatNo,
      targetSeat,
      visibility: "PRIVATE",
      visibleToSeats: [seatNo],
      publicText: `☠️ 你使用了毒药，毒杀了 ${targetSeat}号。`,
      innerThought,
      meta: { kind: "WITCH_POISON" },
      now,
    });
    return;
  }

  // NONE
  state.night.witchActionDone = true;
  appendEvent(state, {
    type: "NIGHT_ACTION",
    actorSeat: seatNo,
    visibility: "PRIVATE",
    visibleToSeats: [seatNo],
    publicText: "🧪 你今晚选择不使用药水。",
    innerThought,
    meta: { kind: "WITCH_NONE" },
    now,
  });
}

export function checkWinCondition(
  state: AuthoritativeGameState
): { winner: Faction; reason: string } | null {
  const aliveWolves = state.seats.filter((s) => s.alive && s.role === "WOLF").length;
  const aliveGods = state.seats.filter(
    (s) => s.alive && s.role != null && GOD_ROLES.has(s.role)
  ).length;
  const aliveVillagers = state.seats.filter(
    (s) => s.alive && s.role === "VILLAGER"
  ).length;

  if (aliveWolves === 0) {
    return {
      winner: "GOOD",
      reason: "所有狼人已被放逐或出局，好人阵营获胜！",
    };
  }
  if (aliveGods === 0) {
    return {
      winner: "WOLF",
      reason: "所有神职已出局（屠神成功），狼人阵营获胜！",
    };
  }
  if (aliveVillagers === 0) {
    return {
      winner: "WOLF",
      reason: "所有平民已出局（屠民成功），狼人阵营获胜！",
    };
  }
  return null;
}

function finalizeGameOver(
  state: AuthoritativeGameState,
  winner: Faction,
  reason: string,
  now: number
): void {
  state.phase = "GAME_OVER";
  state.phaseDeadlineAt = null;
  state.typingSeat = null;
  state.winner = winner;
  state.winReason = reason;

  appendEvent(state, {
    type: "GAME_OVER",
    visibility: "PUBLIC",
    publicText: `🏆 对局结束！${reason}`,
    meta: { winner, reason },
    now,
  });
}

function buildSpeakingOrder(
  state: AuthoritativeGameState,
  nightDeadSeats: number[],
  rng: RngFn = Math.random
): number[] {
  const aliveSeats = state.seats.filter((s) => s.alive).map((s) => s.seatNo);
  if (aliveSeats.length === 0) return [];

  const clockwise = state.day % 2 === 1;
  let anchor: number;

  if (nightDeadSeats.length > 0) {
    anchor = Math.min(...nightDeadSeats);
  } else {
    anchor = Math.floor(rng() * 9) + 1;
  }

  const order: number[] = [];
  for (let step = 1; step <= 9; step++) {
    const seatNo = clockwise
      ? ((anchor - 1 + step) % 9) + 1
      : ((anchor - 1 - step + 90) % 9) + 1;
    if (aliveSeats.includes(seatNo)) {
      order.push(seatNo);
    }
  }
  return order;
}

function enterDaySpeaking(
  state: AuthoritativeGameState,
  nightDeadSeats: number[],
  now: number,
  rng: RngFn = Math.random
): void {
  const order = buildSpeakingOrder(state, nightDeadSeats, rng);
  state.phase = "DAY_SPEAKING";
  state.speakingQueue = order;
  state.currentSpeakerIndex = 0;
  state.typingSeat = null;
  state.phaseDeadlineAt =
    now + Math.round((state.config.speakSeconds * 1000) / state.speedMultiplier);

  appendEvent(state, {
    type: "SYSTEM",
    visibility: "PUBLIC",
    publicText: `☀️ 进入第 ${state.day} 天白天发言阶段，发言顺序：${order
      .map((n) => `${n}号`)
      .join(" → ")}。`,
    meta: { speakingOrder: order },
    now,
  });
}

export function resolveNightAndStartDay(
  state: AuthoritativeGameState,
  now = Date.now(),
  rng: RngFn = Math.random
): void {
  if (state.phase !== "NIGHT_WITCH" || !state.night) {
    throw new Error("当前无法结算黑夜");
  }

  const { wolfTargetLocked, witchSaved, witchPoisonTarget } = state.night;
  const wolfVictim = wolfTargetLocked != null && !witchSaved ? wolfTargetLocked : null;
  const poisonVictim = witchPoisonTarget;

  const deadMap = new Map<number, "WOLF_KILL" | "WITCH_POISON">();
  if (wolfVictim != null) {
    deadMap.set(wolfVictim, "WOLF_KILL");
  }
  if (poisonVictim != null) {
    // Poison overrides wolf kill for Hunter gun denial rule
    deadMap.set(poisonVictim, "WITCH_POISON");
  }

  const deadSeats = [...deadMap.keys()].sort((a, b) => a - b);

  let hunterNightSeat: number | null = null;
  for (const seatNo of deadSeats) {
    const seat = getSeat(state, seatNo);
    const reason = deadMap.get(seatNo)!;
    seat.alive = false;
    seat.deathDay = state.day;
    seat.deathReason = reason;

    if (seat.role === "HUNTER") {
      if (reason === "WITCH_POISON") {
        seat.hunterCanShoot = false;
        appendEvent(state, {
          type: "SYSTEM",
          visibility: "PRIVATE",
          visibleToSeats: [seatNo],
          publicText: "☠️ 你被女巫毒杀，本局无法发动开枪技能。",
          now,
        });
      } else if (seat.hunterCanShoot) {
        hunterNightSeat = seatNo;
      }
    }
  }

  state.night = null;
  state.ledger.deaths.push({
    day: state.day,
    phase: "NIGHT",
    deadSeats,
  });

  appendEvent(state, {
    type: "DEATH_ANNOUNCE",
    visibility: "PUBLIC",
    publicText:
      deadSeats.length === 0
        ? `🌅 天亮了！第 ${state.day} 夜是平安夜，无人倒牌。`
        : `🌅 天亮了！昨晚倒牌的玩家是：${deadSeats.map((n) => `${n}号`).join("、")}。`,
    meta: { deadSeats },
    now,
  });

  // Immediate Win Check #1 (knife precedes gun if gods/villagers wiped out)
  const win = checkWinCondition(state);
  if (win) {
    finalizeGameOver(state, win.winner, win.reason, now);
    return;
  }

  // Hunter shot at dawn if eligible
  if (hunterNightSeat !== null) {
    state.phase = "HUNTER_NIGHT_SHOT";
    state.pendingHunterSeat = hunterNightSeat;
    state.pendingHunterContext = "NIGHT";
    state.pendingNightDeathsForLastWords = state.day === 1 ? [...deadSeats] : [];
    state.phaseDeadlineAt =
      now + Math.round((state.config.hunterSeconds * 1000) / state.speedMultiplier);

    appendEvent(state, {
      type: "SYSTEM",
      visibility: "PUBLIC",
      publicText: `🔫 ${hunterNightSeat}号 触发猎人技能，请选择是否开枪带走一名玩家。`,
      now,
    });
    return;
  }

  // Day 1 night deaths get last words
  if (state.day === 1 && deadSeats.length > 0) {
    state.phase = "FIRST_NIGHT_LAST_WORDS";
    state.lastWordsQueue = [...deadSeats];
    state.currentLastWordsIndex = 0;
    state.phaseDeadlineAt =
      now + Math.round((state.config.lastWordsSeconds * 1000) / state.speedMultiplier);

    appendEvent(state, {
      type: "SYSTEM",
      visibility: "PUBLIC",
      publicText: `🕊️ 首夜倒牌玩家有遗言，请 ${deadSeats[0]}号 发表遗言。`,
      now,
    });
    return;
  }

  enterDaySpeaking(state, deadSeats, now, rng);
}

export function submitHunterShot(
  state: AuthoritativeGameState,
  seatNo: number,
  targetSeat: number | null,
  innerThought?: string,
  now = Date.now(),
  rng: RngFn = Math.random
): void {
  if (state.phase !== "HUNTER_NIGHT_SHOT" && state.phase !== "HUNTER_EXILE_SHOT") {
    throw new Error("当前不是猎人开枪阶段");
  }
  if (seatNo !== state.pendingHunterSeat) {
    throw new Error("你不是当前待开枪的猎人");
  }

  const hunter = getSeat(state, seatNo);
  hunter.hunterCanShoot = false;
  const ctx = state.pendingHunterContext;
  const pendingLW = [...state.pendingNightDeathsForLastWords];

  if (targetSeat !== null) {
    const target = getSeat(state, targetSeat);
    if (!target.alive) {
      throw new Error("不能枪杀已出局玩家");
    }
    target.alive = false;
    target.deathDay = state.day;
    target.deathReason = "HUNTER_SHOT";

    state.ledger.deaths.push({
      day: state.day,
      phase: "DAY",
      deadSeats: [targetSeat],
      hunterShotSeat: targetSeat,
    });

    appendEvent(state, {
      type: "HUNTER_SHOT",
      actorSeat: seatNo,
      targetSeat,
      visibility: "PUBLIC",
      publicText: `🔫 猎人 ${seatNo}号 翻牌开枪，带走了 ${targetSeat}号！`,
      innerThought,
      now,
    });
  } else {
    appendEvent(state, {
      type: "HUNTER_SHOT",
      actorSeat: seatNo,
      targetSeat: null,
      visibility: "PUBLIC",
      publicText: `🔫 猎人 ${seatNo}号 翻牌选择压枪，未带走任何人。`,
      innerThought,
      now,
    });
  }

  state.pendingHunterSeat = null;
  state.pendingHunterContext = null;
  state.pendingNightDeathsForLastWords = [];

  const win = checkWinCondition(state);
  if (win) {
    finalizeGameOver(state, win.winner, win.reason, now);
    return;
  }

  if (ctx === "NIGHT") {
    if (state.day === 1) {
      const lwQueue = [...pendingLW];
      if (targetSeat !== null && !lwQueue.includes(targetSeat)) {
        lwQueue.push(targetSeat);
      }
      if (lwQueue.length > 0) {
        state.phase = "FIRST_NIGHT_LAST_WORDS";
        state.lastWordsQueue = lwQueue;
        state.currentLastWordsIndex = 0;
        state.phaseDeadlineAt =
          now + Math.round((state.config.lastWordsSeconds * 1000) / state.speedMultiplier);
        appendEvent(state, {
          type: "SYSTEM",
          visibility: "PUBLIC",
          publicText: `🕊️ 首夜出局玩家依次发表遗言，请 ${lwQueue[0]}号 发言。`,
          now,
        });
        return;
      }
    }
    enterDaySpeaking(state, pendingLW, now, rng);
    return;
  }

  // ctx === "EXILE"
  state.day += 1;
  enterNightWolf(state, now, rng);
}

export function submitSpeech(
  state: AuthoritativeGameState,
  seatNo: number,
  text: string,
  finishTurn: boolean,
  innerThought?: string,
  beliefUpdate?: Record<string, string>,
  now = Date.now(),
  rng: RngFn = Math.random
): void {
  const isLastWords =
    state.phase === "FIRST_NIGHT_LAST_WORDS" || state.phase === "EXILE_LAST_WORDS";
  const isSpeaking =
    state.phase === "DAY_SPEAKING" || state.phase === "PK_SPEAKING";

  if (!isLastWords && !isSpeaking) {
    throw new Error("当前不在发言阶段");
  }

  const expectedSeat = isLastWords
    ? state.lastWordsQueue[state.currentLastWordsIndex]
    : state.speakingQueue[state.currentSpeakerIndex];

  if (seatNo !== expectedSeat) {
    throw new Error(`当前轮到 ${expectedSeat}号 发言，请等待麦序`);
  }

  const seat = getSeat(state, seatNo);
  if (beliefUpdate) {
    seat.beliefState = { ...seat.beliefState, ...beliefUpdate };
  }

  const cleaned = text.trim();
  if (cleaned) {
    appendEvent(state, {
      type: isLastWords ? "LAST_WORDS" : "SPEECH",
      actorSeat: seatNo,
      visibility: "PUBLIC",
      publicText: cleaned,
      innerThought,
      beliefUpdate,
      now,
    });
  } else if (finishTurn) {
    appendEvent(state, {
      type: isLastWords ? "LAST_WORDS" : "SPEECH",
      actorSeat: seatNo,
      visibility: "PUBLIC",
      publicText: "过麦。",
      innerThought,
      beliefUpdate,
      now,
    });
  }

  if (!finishTurn) return;

  state.typingSeat = null;

  if (isLastWords) {
    state.currentLastWordsIndex += 1;
    if (state.currentLastWordsIndex < state.lastWordsQueue.length) {
      const nextSeat = state.lastWordsQueue[state.currentLastWordsIndex];
      state.phaseDeadlineAt =
        now + Math.round((state.config.lastWordsSeconds * 1000) / state.speedMultiplier);
      appendEvent(state, {
        type: "SYSTEM",
        visibility: "PUBLIC",
        publicText: `🕊️ 请 ${nextSeat}号 发表遗言。`,
        now,
      });
      return;
    }

    if (state.phase === "FIRST_NIGHT_LAST_WORDS") {
      const nightDeaths = [...state.lastWordsQueue];
      enterDaySpeaking(state, nightDeaths, now, rng);
      return;
    }

    // EXILE_LAST_WORDS finished -> check exiled Hunter
    const exiledSeatNo = state.lastWordsQueue[0];
    const exiledSeat = getSeat(state, exiledSeatNo);
    if (exiledSeat.role === "HUNTER" && exiledSeat.hunterCanShoot) {
      state.phase = "HUNTER_EXILE_SHOT";
      state.pendingHunterSeat = exiledSeatNo;
      state.pendingHunterContext = "EXILE";
      state.phaseDeadlineAt =
        now + Math.round((state.config.hunterSeconds * 1000) / state.speedMultiplier);
      appendEvent(state, {
        type: "SYSTEM",
        visibility: "PUBLIC",
        publicText: `🔫 放逐玩家 ${exiledSeatNo}号 为猎人，请选择是否开枪带人！`,
        now,
      });
      return;
    }

    state.day += 1;
    enterNightWolf(state, now, rng);
    return;
  }

  // DAY_SPEAKING or PK_SPEAKING
  state.currentSpeakerIndex += 1;
  if (state.currentSpeakerIndex < state.speakingQueue.length) {
    const duration =
      state.phase === "PK_SPEAKING"
        ? state.config.pkSpeakSeconds
        : state.config.speakSeconds;
    state.phaseDeadlineAt =
      now + Math.round((duration * 1000) / state.speedMultiplier);
    return;
  }

  // Transition to voting
  const aliveSeats = state.seats.filter((s) => s.alive).map((s) => s.seatNo);
  if (state.phase === "DAY_SPEAKING") {
    state.phase = "VOTE_MAIN";
    state.voteBallots = {};
    state.pkCandidates = aliveSeats;
    state.eligibleVoters = aliveSeats;
    state.phaseDeadlineAt =
      now + Math.round((state.config.voteSeconds * 1000) / state.speedMultiplier);
    appendEvent(state, {
      type: "SYSTEM",
      visibility: "PUBLIC",
      publicText: `🗳️ 白天发言结束，请所有存活玩家投票放逐（可弃票）。`,
      now,
    });
  } else {
    // PK_SPEAKING -> VOTE_PK
    state.phase = "VOTE_PK";
    state.voteBallots = {};
    const nonPkAlive = aliveSeats.filter((n) => !state.pkCandidates.includes(n));
    state.eligibleVoters = nonPkAlive.length > 0 ? nonPkAlive : aliveSeats;
    state.phaseDeadlineAt =
      now + Math.round((state.config.voteSeconds * 1000) / state.speedMultiplier);
    appendEvent(state, {
      type: "SYSTEM",
      visibility: "PUBLIC",
      publicText: `🗳️ PK 发言结束，请 ${state.eligibleVoters
        .map((n) => `${n}号`)
        .join("、")} 在 [${state.pkCandidates
        .map((n) => `${n}号`)
        .join(" / ")}] 中投票放逐。`,
      now,
    });
  }
}

export function triggerSelfDestruct(
  state: AuthoritativeGameState,
  seatNo: number,
  finalWords?: string,
  innerThought?: string,
  now = Date.now(),
  rng: RngFn = Math.random
): void {
  if (
    state.phase !== "FIRST_NIGHT_LAST_WORDS" &&
    state.phase !== "DAY_SPEAKING" &&
    state.phase !== "PK_SPEAKING"
  ) {
    throw new Error("仅白天发言/遗言/PK 阶段允许狼人自爆");
  }
  const seat = getSeat(state, seatNo);
  if (!seat.alive || seat.role !== "WOLF") {
    throw new Error("只有存活狼人可以自爆");
  }

  seat.alive = false;
  seat.deathDay = state.day;
  seat.deathReason = "SELF_DESTRUCT";
  state.typingSeat = null;

  state.ledger.selfDestructs.push({ day: state.day, seatNo });
  state.ledger.deaths.push({
    day: state.day,
    phase: "DAY",
    deadSeats: [seatNo],
    selfDestructSeat: seatNo,
  });

  const extra = finalWords?.trim() ? `「${finalWords.trim()}」` : "";
  appendEvent(state, {
    type: "SELF_DESTRUCT",
    actorSeat: seatNo,
    visibility: "PUBLIC",
    publicText: `💥 ${seatNo}号 翻牌自爆！${extra} 本轮白天立刻中断，直接进入黑夜！`,
    innerThought,
    now,
  });

  const win = checkWinCondition(state);
  if (win) {
    finalizeGameOver(state, win.winner, win.reason, now);
    return;
  }

  state.day += 1;
  enterNightWolf(state, now, rng);
}

export function submitVote(
  state: AuthoritativeGameState,
  seatNo: number,
  targetSeat: number | null,
  innerThought?: string,
  now = Date.now()
): void {
  if (state.phase !== "VOTE_MAIN" && state.phase !== "VOTE_PK") {
    throw new Error("当前不是投票阶段");
  }
  if (!state.eligibleVoters.includes(seatNo)) {
    throw new Error("你不在本轮有效投票名单中");
  }
  if (targetSeat !== null && !state.pkCandidates.includes(targetSeat)) {
    throw new Error("所选目标不在候选放逐名单中");
  }
  state.voteBallots[seatNo] = targetSeat;
  if (innerThought) {
    appendEvent(state, {
      type: "VOTE",
      actorSeat: seatNo,
      targetSeat,
      visibility: "GM_ONLY",
      publicText: `${seatNo}号投票决策：${targetSeat !== null ? `${targetSeat}号` : "弃票"}`,
      innerThought,
      now,
    });
  }
}

export function resolveVotes(
  state: AuthoritativeGameState,
  now = Date.now(),
  rng: RngFn = Math.random
): VoteRecord {
  if (state.phase !== "VOTE_MAIN" && state.phase !== "VOTE_PK") {
    throw new Error("当前不在投票阶段");
  }

  const round: "MAIN" | "PK" = state.phase === "VOTE_MAIN" ? "MAIN" : "PK";
  const ballots: Record<number, number | null> = {};
  const tally: Record<number, number> = {};

  for (const voter of state.eligibleVoters) {
    const choice = Object.prototype.hasOwnProperty.call(state.voteBallots, voter)
      ? state.voteBallots[voter]
      : null;
    ballots[voter] = choice;
    if (choice !== null) {
      tally[choice] = (tally[choice] ?? 0) + 1;
    }
  }

  // Format transparent vote summary
  const grouped = new Map<string, number[]>();
  for (const voter of state.eligibleVoters) {
    const target = ballots[voter];
    const key = target !== null ? `${target}号` : "弃票";
    const list = grouped.get(key) ?? [];
    list.push(voter);
    grouped.set(key, list);
  }
  const detailLines = [...grouped.entries()].map(
    ([targetLabel, voters]) =>
      `${voters.map((v) => `${v}号`).join("、")} → ${targetLabel}（${voters.length}票）`
  );

  let maxVotes = 0;
  for (const count of Object.values(tally)) {
    if (count > maxVotes) maxVotes = count;
  }

  const topSeats =
    maxVotes > 0
      ? Object.entries(tally)
          .filter(([, c]) => c === maxVotes)
          .map(([s]) => Number(s))
          .sort((a, b) => a - b)
      : [];

  let outcome: VoteRecord["outcome"];
  let exiledSeat: number | null = null;

  if (topSeats.length === 0) {
    outcome = "PEACE_DAY";
  } else if (topSeats.length === 1) {
    outcome = "EXILED";
    exiledSeat = topSeats[0];
  } else {
    outcome = round === "MAIN" ? "TIE_PK" : "PEACE_DAY";
  }

  const record: VoteRecord = {
    day: state.day,
    round,
    candidates: [...state.pkCandidates],
    ballots,
    tally,
    outcome,
    exiledSeat,
  };
  state.ledger.votes.push(record);

  const summaryHeader =
    outcome === "EXILED"
      ? `📊 投票结果：${exiledSeat}号 以 ${maxVotes} 票被放逐出局！`
      : outcome === "TIE_PK"
        ? `📊 投票平票！${topSeats.map((n) => `${n}号`).join("、")} 同获 ${maxVotes} 票，进入 PK 发言！`
        : `📊 投票结果：${maxVotes === 0 ? "全员弃票" : "二次投票依然平票"}，本轮平安日无人出局。`;

  appendEvent(state, {
    type: "VOTE",
    targetSeat: exiledSeat,
    visibility: "PUBLIC",
    publicText: `${summaryHeader}\n${detailLines.join(" | ")}`,
    meta: { voteRecord: record },
    now,
  });

  if (outcome === "TIE_PK") {
    state.phase = "PK_SPEAKING";
    state.pkCandidates = topSeats;
    state.speakingQueue = topSeats;
    state.currentSpeakerIndex = 0;
    state.phaseDeadlineAt =
      now + Math.round((state.config.pkSpeakSeconds * 1000) / state.speedMultiplier);
    return record;
  }

  if (outcome === "PEACE_DAY") {
    state.day += 1;
    enterNightWolf(state, now, rng);
    return record;
  }

  // Exiled
  const seat = getSeat(state, exiledSeat!);
  seat.alive = false;
  seat.deathDay = state.day;
  seat.deathReason = "EXILE";
  state.ledger.deaths.push({
    day: state.day,
    phase: "DAY",
    deadSeats: [exiledSeat!],
    exiledSeat: exiledSeat!,
  });

  const win = checkWinCondition(state);
  if (win) {
    finalizeGameOver(state, win.winner, win.reason, now);
    return record;
  }

  state.phase = "EXILE_LAST_WORDS";
  state.lastWordsQueue = [exiledSeat!];
  state.currentLastWordsIndex = 0;
  state.phaseDeadlineAt =
    now + Math.round((state.config.lastWordsSeconds * 1000) / state.speedMultiplier);

  appendEvent(state, {
    type: "SYSTEM",
    visibility: "PUBLIC",
    publicText: `🕊️ 请被放逐的 ${exiledSeat}号 发表遗言。`,
    now,
  });
  return record;
}
