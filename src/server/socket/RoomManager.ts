import crypto from "node:crypto";
import type { Server, Socket } from "socket.io";
import { getPersonaById } from "@/shared/personas";
import type {
  AuthoritativeGameState,
  BYOKConfig,
  RoomConfig,
} from "@/shared/types/game";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "@/shared/types/socket";
import {
  clearSeat,
  createRoomState,
  fillEmptySeatsWithAI,
  getSeat,
  lockWolfKillAndEnterWitch,
  resolveNightAndStartDay,
  resolveVotes,
  seatHuman,
  setSeatAI,
  startGame,
  submitHunterShot,
  submitSeerCheck,
  submitSpeech,
  submitVote,
  submitWitchAction,
  submitWolfChat,
  submitWolfKillVote,
  triggerSelfDestruct,
} from "@/server/engine/JudgeStateMachine";
import {
  canViewerUseGodView,
  getCurrentSpeakerSeat,
  projectGameState,
} from "@/server/engine/ViewProjector";
import {
  aiCheckUrgentWolfSelfDestruct,
  aiDecideHunterShot,
  aiDecideSeerCheck,
  aiDecideVote,
  aiDecideWitchAction,
  aiDecideWolfKill,
  aiGenerateDaySpeech,
  aiGenerateWolfChat,
} from "@/server/ai/AgentOrchestrator";
import { resolveLLMConfig } from "@/server/ai/llmClient";
import { persistFinishedMatch } from "./MatchPersistence";

type IOServer = Server<ClientToServerEvents, ServerToClientEvents>;
type IOSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface RoomRuntime {
  state: AuthoritativeGameState;
  byok: BYOKConfig | null; // RAM-only! Destroyed on GAME_OVER
  spectatorGodView: Map<string, boolean>;
  sessionSockets: Map<string, Set<string>>;
  socketToSession: Map<string, string>;
  phaseTimer: NodeJS.Timeout | null;
  nightFloorTimer: NodeJS.Timeout | null;
  aiGeneration: number;
  wolfChatCountThisNight: number;
  aiWolfReevalInFlight: boolean;
  wolfHumanChatGraceUntil: number;
  aiVotesInFlight: boolean;
  voteDeadlineReached: boolean;
  humanSpokeInCurrentTurn: boolean;
  skipToEndActive: boolean;
  persisted: boolean;
}

function generateRoomCode(existing: Set<string>): string {
  for (let i = 0; i < 100; i++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    if (!existing.has(code)) return code;
  }
  return String(Date.now()).slice(-6);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

export class RoomManager {
  private rooms = new Map<string, RoomRuntime>();
  private io: IOServer;

  constructor(io: IOServer) {
    this.io = io;
  }

  public attachSocket(socket: IOSocket): void {
    socket.on("room:create", (payload, cb) => {
      try {
        const roomCode = generateRoomCode(new Set(this.rooms.keys()));
        const state = createRoomState(
          roomCode,
          payload.sessionId,
          payload.nickname || "玩家1",
          { anonymousMode: Boolean(payload.anonymousMode) }
        );
        const byok = payload.byok?.apiKey?.trim() ? payload.byok : null;
        const llmCfg = resolveLLMConfig(byok);

        const room: RoomRuntime = {
          state,
          byok,
          spectatorGodView: new Map(),
          sessionSockets: new Map(),
          socketToSession: new Map(),
          phaseTimer: null,
          nightFloorTimer: null,
          aiGeneration: 0,
          wolfChatCountThisNight: 0,
          aiWolfReevalInFlight: false,
          wolfHumanChatGraceUntil: 0,
          aiVotesInFlight: false,
          voteDeadlineReached: false,
          humanSpokeInCurrentTurn: false,
          skipToEndActive: false,
          persisted: false,
        };

        this.rooms.set(roomCode, room);
        this.bindSocketToRoom(room, socket, payload.sessionId);

        if (payload.mode === "SOLO_AI") {
          fillEmptySeatsWithAI(state, llmCfg.model);
          const matchId = `m_${crypto.randomBytes(6).toString("hex")}`;
          startGame(state, matchId);
          this.broadcastState(room);
          this.onPhaseEntered(room);
        } else {
          this.broadcastState(room);
        }

        cb({ ok: true, roomCode });
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : "创建房间失败" });
      }
    });

    socket.on("room:join", (payload, cb) => {
      try {
        const code = payload.roomCode.trim();
        const room = this.rooms.get(code);
        if (!room) {
          cb({ ok: false, error: "房间不存在或已解散" });
          return;
        }
        const existingSeat = room.state.seats.find(
          (s) => s.occupied && !s.isAI && s.sessionId === payload.sessionId
        );
        if (existingSeat) {
          existingSeat.connected = true;
          existingSeat.socketId = socket.id;
        } else if (room.state.phase === "LOBBY") {
          const seat = seatHuman(room.state, payload.sessionId, payload.nickname);
          seat.socketId = socket.id;
        }
        // Allow spectators to watch finished or in-progress rooms (under strict projection)
        this.bindSocketToRoom(room, socket, payload.sessionId);
        this.broadcastState(room);
        cb({ ok: true, roomCode: code });
      } catch (err) {
        cb({ ok: false, error: err instanceof Error ? err.message : "加入房间失败" });
      }
    });

    socket.on("room:configureSeat", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        if (payload.action === "TAKE_SEAT") {
          const existing = room.state.seats.find(
            (s) => s.occupied && !s.isAI && s.sessionId === payload.sessionId
          );
          const nick = existing?.nickname || "玩家";
          seatHuman(room.state, payload.sessionId, nick, payload.seatNo);
        } else {
          this.requireHost(room, payload.sessionId);
          const modelLabel = resolveLLMConfig(room.byok).model;
          if (payload.action === "SET_AI") {
            setSeatAI(room.state, payload.seatNo, payload.personaId, modelLabel);
          } else if (payload.action === "CLEAR_SEAT") {
            clearSeat(room.state, payload.seatNo);
          }
        }
        this.broadcastState(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "操作失败" });
      }
    });

    socket.on("room:fillAI", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        this.requireHost(room, payload.sessionId);
        const modelLabel = resolveLLMConfig(room.byok).model;
        fillEmptySeatsWithAI(room.state, modelLabel);
        this.broadcastState(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "填充 AI 失败" });
      }
    });

    socket.on("room:updateSettings", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        this.requireHost(room, payload.sessionId);
        if (room.state.phase !== "LOBBY") {
          throw new Error("对局进行中无法修改房间设置");
        }
        if (payload.config) {
          room.state.config = { ...room.state.config, ...payload.config };
        }
        if (payload.clearByok) {
          room.byok = null;
        } else if (payload.byok?.apiKey?.trim()) {
          room.byok = payload.byok;
        }
        const modelLabel = resolveLLMConfig(room.byok).model;
        for (const s of room.state.seats) {
          if (s.isAI) s.modelName = modelLabel;
        }
        this.broadcastState(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "更新设置失败" });
      }
    });

    socket.on("room:start", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        this.requireHost(room, payload.sessionId);
        const modelLabel = resolveLLMConfig(room.byok).model;
        fillEmptySeatsWithAI(room.state, modelLabel);
        const matchId = `m_${crypto.randomBytes(6).toString("hex")}`;
        startGame(room.state, matchId);
        room.persisted = false;
        room.skipToEndActive = false;
        this.broadcastState(room);
        this.onPhaseEntered(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "开局失败" });
      }
    });

    socket.on("room:reclaimControl", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        seat.aiTakeover = false;
        seat.connected = true;
        this.broadcastState(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "解除托管失败" });
      }
    });

    socket.on("game:wolfChat", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        submitWolfChat(room.state, seat.seatNo, payload.text);
        room.wolfChatCountThisNight += 1;
        // Give AI wolf teammates time to read & update their knife votes before locking!
        room.wolfHumanChatGraceUntil = Date.now() + 4500;
        this.broadcastState(room);
        void this.triggerAIWolfResponseToHuman(room, room.aiGeneration);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "发送失败" });
      }
    });

    socket.on("game:wolfKill", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        submitWolfKillVote(room.state, seat.seatNo, payload.targetSeat);
        this.broadcastState(room);
        this.checkWolfPhaseCompletion(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "落刀失败" });
      }
    });

    socket.on("game:seerCheck", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        submitSeerCheck(room.state, seat.seatNo, payload.targetSeat);
        this.broadcastState(room);
        this.checkNightAllDone(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "查验失败" });
      }
    });

    socket.on("game:witchAction", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        submitWitchAction(room.state, seat.seatNo, payload.action, payload.targetSeat);
        this.broadcastState(room);
        this.checkNightAllDone(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "用药失败" });
      }
    });

    socket.on("game:speak", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        const prevPhase = room.state.phase;
        if (payload.text.trim()) {
          room.humanSpokeInCurrentTurn = true;
        }
        submitSpeech(room.state, seat.seatNo, payload.text, payload.finishTurn);
        this.broadcastState(room);
        if (payload.finishTurn) {
          void this.handleAfterSpeechTurn(room, seat.seatNo, payload.text, prevPhase);
        }
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "发言失败" });
      }
    });

    socket.on("game:vote", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        submitVote(room.state, seat.seatNo, payload.targetSeat);
        this.broadcastState(room);
        this.checkVoteCompletion(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "投票失败" });
      }
    });

    socket.on("game:hunterShoot", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        submitHunterShot(room.state, seat.seatNo, payload.targetSeat);
        this.broadcastState(room);
        this.onPhaseEntered(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "开枪失败" });
      }
    });

    socket.on("game:selfDestruct", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        const seat = this.requireHumanSeat(room, payload.sessionId);
        triggerSelfDestruct(room.state, seat.seatNo, payload.finalWords);
        this.broadcastState(room);
        this.onPhaseEntered(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "自爆失败" });
      }
    });

    socket.on("game:spectatorControl", (payload, cb) => {
      try {
        const room = this.requireRoom(payload.roomCode);
        if (!canViewerUseGodView(room.state)) {
          throw new Error("仍有真人玩家存活，禁止开启上帝视角或倍速控制");
        }
        if (typeof payload.godView === "boolean") {
          room.spectatorGodView.set(payload.sessionId, payload.godView);
        }
        if (payload.speedMultiplier) {
          room.state.speedMultiplier = payload.speedMultiplier;
        }
        if (payload.skipToEnd) {
          room.skipToEndActive = true;
          room.state.speedMultiplier = 5;
          room.spectatorGodView.set(payload.sessionId, true);
          if (room.state.night) {
            room.state.night.minEndAt = Date.now();
          }
          this.checkNightAllDone(room);
        }
        this.broadcastState(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : "观战控制失败" });
      }
    });

    socket.on("disconnect", () => {
      for (const room of this.rooms.values()) {
        const sessionId = room.socketToSession.get(socket.id);
        if (!sessionId) continue;
        room.socketToSession.delete(socket.id);
        const set = room.sessionSockets.get(sessionId);
        if (set) {
          set.delete(socket.id);
          if (set.size === 0) {
            room.sessionSockets.delete(sessionId);
            const seat = room.state.seats.find(
              (s) => s.occupied && !s.isAI && s.sessionId === sessionId
            );
            if (seat) {
              seat.connected = false;
              this.broadcastState(room);
            }
          }
        }
      }
    });
  }

  private bindSocketToRoom(room: RoomRuntime, socket: IOSocket, sessionId: string): void {
    socket.join(room.state.roomCode);
    room.socketToSession.set(socket.id, sessionId);
    let set = room.sessionSockets.get(sessionId);
    if (!set) {
      set = new Set();
      room.sessionSockets.set(sessionId, set);
    }
    set.add(socket.id);
  }

  private requireRoom(roomCode: string): RoomRuntime {
    const room = this.rooms.get(roomCode.trim());
    if (!room) throw new Error("房间不存在");
    return room;
  }

  private requireHost(room: RoomRuntime, sessionId: string): void {
    if (room.state.hostSessionId !== sessionId) {
      throw new Error("只有房主可以执行此操作");
    }
  }

  private requireHumanSeat(room: RoomRuntime, sessionId: string) {
    const seat = room.state.seats.find(
      (s) => s.occupied && !s.isAI && s.sessionId === sessionId
    );
    if (!seat) throw new Error("你不是本房间已入座的真人玩家");
    return seat;
  }

  private clearTimers(room: RoomRuntime): void {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
    if (room.nightFloorTimer) {
      clearTimeout(room.nightFloorTimer);
      room.nightFloorTimer = null;
    }
  }

  private broadcastState(room: RoomRuntime): void {
    const hasCustomModel = Boolean(room.byok?.apiKey);
    const customModelLabel = room.byok?.model || resolveLLMConfig(room.byok).model;
    const now = Date.now();

    for (const [sessionId, socketIds] of room.sessionSockets.entries()) {
      const godViewReq = room.spectatorGodView.get(sessionId) ?? false;
      const projected = projectGameState(
        room.state,
        sessionId,
        godViewReq,
        hasCustomModel,
        customModelLabel,
        now
      );
      for (const sid of socketIds) {
        this.io.to(sid).emit("room:state", projected);
      }
    }
  }

  private isAIControlled(room: RoomRuntime, seatNo: number): boolean {
    const s = getSeat(room.state, seatNo);
    return s.isAI || s.aiTakeover || !s.connected;
  }

  private onPhaseEntered(room: RoomRuntime): void {
    this.clearTimers(room);
    room.aiGeneration += 1;
    const gen = room.aiGeneration;
    const { phase } = room.state;

    if (phase === "GAME_OVER") {
      // Wipe BYOK key from RAM immediately upon match end!
      room.byok = null;
      if (!room.persisted) {
        room.persisted = true;
        void persistFinishedMatch(room.state).then(() => {
          this.broadcastState(room);
        });
      }
      return;
    }

    if (phase === "NIGHT_WOLF") {
      room.wolfChatCountThisNight = 0;
      room.aiWolfReevalInFlight = false;
      room.wolfHumanChatGraceUntil = 0;
      void this.runNightWolfOrchestration(room, gen);
      return;
    }

    if (phase === "NIGHT_WITCH") {
      void this.runNightWitchOrchestration(room, gen);
      return;
    }

    if (phase === "HUNTER_NIGHT_SHOT" || phase === "HUNTER_EXILE_SHOT") {
      void this.runHunterOrchestration(room, gen);
      return;
    }

    if (
      phase === "FIRST_NIGHT_LAST_WORDS" ||
      phase === "DAY_SPEAKING" ||
      phase === "PK_SPEAKING" ||
      phase === "EXILE_LAST_WORDS"
    ) {
      room.humanSpokeInCurrentTurn = false;
      void this.runSpeakerTurn(room, gen);
      return;
    }

    if (phase === "VOTE_MAIN" || phase === "VOTE_PK") {
      void this.runVoteOrchestration(room, gen);
      return;
    }
  }

  // ==================== NIGHT ORCHESTRATION ====================

  private async runNightWolfOrchestration(room: RoomRuntime, gen: number): Promise<void> {
    const { state } = room;

    // 1. Run AI Seer check in parallel with wolves!
    const aliveSeer = state.seats.find((s) => s.alive && s.role === "SEER");
    if (aliveSeer && !state.night?.seerSubmitted && this.isAIControlled(room, aliveSeer.seatNo)) {
      void (async () => {
        await sleep(room.skipToEndActive ? 50 : 1200 / state.speedMultiplier);
        if (room.aiGeneration !== gen || !state.night || state.night.seerSubmitted) return;
        const res = await aiDecideSeerCheck(state, aliveSeer, room.byok);
        if (room.aiGeneration !== gen || !state.night || state.night.seerSubmitted) return;
        submitSeerCheck(state, aliveSeer.seatNo, res.targetSeat, res.innerThought);
        this.broadcastState(room);
      })();
    }

    // 2. Deadline timer for NIGHT_WOLF
    const waitMs = Math.max(
      2000,
      (state.phaseDeadlineAt ?? Date.now() + 30000) - Date.now()
    );
    room.phaseTimer = setTimeout(() => {
      if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WOLF") return;
      lockWolfKillAndEnterWitch(room.state);
      this.broadcastState(room);
      this.onPhaseEntered(room);
    }, waitMs);

    // 3. AI Wolves night chat + kill vote
    const aliveWolves = state.seats.filter((s) => s.alive && s.role === "WOLF");
    const aiWolves = aliveWolves.filter((w) => this.isAIControlled(room, w.seatNo));
    const hasHumanWolf = aliveWolves.some((w) => !this.isAIControlled(room, w.seatNo));

    // Staggered tactical discussion among AI wolves:
    // - Only 1 alive wolf left (solo wolf): skip night chat completely, go straight to knife!
    // - Day 1: up to 2 short callouts (1 if human wolf present so human can lead);
    // - Day 2+: 1 quick knife callout.
    const maxInitialWolfMsgs =
      aliveWolves.length <= 1
        ? 0
        : state.day === 1
          ? hasHumanWolf
            ? 1
            : Math.min(aiWolves.length, 2)
          : Math.min(aiWolves.length, 1);

    for (let i = 0; i < maxInitialWolfMsgs; i++) {
      const wolf = aiWolves[i];
      await sleep(room.skipToEndActive ? 40 : (1100 + i * 900) / state.speedMultiplier);
      if (room.aiGeneration !== gen || state.phase !== "NIGHT_WOLF") return;
      const chatRes = await aiGenerateWolfChat(state, wolf, room.byok);
      if (room.aiGeneration !== gen || state.phase !== "NIGHT_WOLF") return;
      submitWolfChat(state, wolf.seatNo, chatRes.chatMessage, chatRes.innerThought);
      room.wolfChatCountThisNight += 1;
      if (chatRes.suggestedKill !== null) {
        submitWolfKillVote(state, wolf.seatNo, chatRes.suggestedKill);
      }
      this.broadcastState(room);
    }

    // Have all remaining AI wolves cast their initial kill votes
    for (const wolf of aiWolves) {
      if (room.aiGeneration !== gen || state.phase !== "NIGHT_WOLF") return;
      if (
        state.night &&
        Object.prototype.hasOwnProperty.call(state.night.wolfVotes, wolf.seatNo)
      ) {
        continue;
      }
      const voteRes = await aiDecideWolfKill(state, wolf, room.byok);
      if (room.aiGeneration !== gen || state.phase !== "NIGHT_WOLF") return;
      submitWolfKillVote(state, wolf.seatNo, voteRes.targetSeat);
      this.broadcastState(room);
    }

    this.checkWolfPhaseCompletion(room);
  }

  private async triggerAIWolfResponseToHuman(room: RoomRuntime, gen: number): Promise<void> {
    if (room.state.phase !== "NIGHT_WOLF") return;
    if (room.wolfChatCountThisNight >= 6) return;
    const aiWolves = room.state.seats.filter(
      (s) => s.alive && s.role === "WOLF" && this.isAIControlled(room, s.seatNo)
    );
    if (aiWolves.length === 0) return;

    room.aiWolfReevalInFlight = true;
    try {
      const responder = aiWolves[room.wolfChatCountThisNight % aiWolves.length];
      await sleep(500);
      if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WOLF") return;

      // 1. Responder replies to human's tactic in wolf chat
      const res = await aiGenerateWolfChat(room.state, responder, room.byok);
      if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WOLF") return;
      submitWolfChat(room.state, responder.seatNo, res.chatMessage, res.innerThought);
      room.wolfChatCountThisNight += 1;
      if (res.suggestedKill !== null) {
        submitWolfKillVote(room.state, responder.seatNo, res.suggestedKill);
      }
      this.broadcastState(room);

      // 2. Other AI wolves also re-evaluate their knife votes to align with human & updated chat!
      const otherAIWolves = aiWolves.filter((w) => w.seatNo !== responder.seatNo);
      await Promise.all(
        otherAIWolves.map(async (wolf) => {
          const voteRes = await aiDecideWolfKill(room.state, wolf, room.byok);
          if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WOLF") return;
          submitWolfKillVote(room.state, wolf.seatNo, voteRes.targetSeat);
        })
      );
      if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WOLF") return;
      this.broadcastState(room);
    } finally {
      if (room.aiGeneration === gen) {
        room.aiWolfReevalInFlight = false;
        room.wolfHumanChatGraceUntil = 0;
        this.checkWolfPhaseCompletion(room);
      }
    }
  }

  private checkWolfPhaseCompletion(room: RoomRuntime): void {
    const { state } = room;
    if (state.phase !== "NIGHT_WOLF" || !state.night) return;
    if (room.aiWolfReevalInFlight) return;
    const aliveWolves = state.seats.filter((s) => s.alive && s.role === "WOLF");
    const allVoted = aliveWolves.every((w) =>
      Object.prototype.hasOwnProperty.call(state.night!.wolfVotes, w.seatNo)
    );
    if (allVoted) {
      const gen = room.aiGeneration;
      const graceRemaining = Math.max(0, room.wolfHumanChatGraceUntil - Date.now());
      const delayMs = room.skipToEndActive
        ? 30
        : Math.max(graceRemaining, 1100 / state.speedMultiplier);
      setTimeout(() => {
        if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WOLF") return;
        if (room.aiWolfReevalInFlight) return;
        lockWolfKillAndEnterWitch(room.state);
        this.broadcastState(room);
        this.onPhaseEntered(room);
      }, delayMs);
    }
  }

  private async runNightWitchOrchestration(room: RoomRuntime, gen: number): Promise<void> {
    const { state } = room;

    // Deadline timer for NIGHT_WITCH (also covers delayed Human Seer)
    const waitMs = Math.max(
      2000,
      (state.phaseDeadlineAt ?? Date.now() + 20000) - Date.now()
    );
    room.phaseTimer = setTimeout(() => {
      if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WITCH") return;
      // Auto-complete any missing Seer/Witch action on timeout
      const aliveSeer = room.state.seats.find((s) => s.alive && s.role === "SEER");
      if (aliveSeer && room.state.night && !room.state.night.seerSubmitted) {
        const checked = new Set(aliveSeer.seerChecks.map((c) => c.targetSeat));
        const target =
          room.state.seats.find((s) => s.alive && s.seatNo !== aliveSeer.seatNo && !checked.has(s.seatNo)) ??
          room.state.seats.find((s) => s.alive && s.seatNo !== aliveSeer.seatNo);
        if (target) {
          submitSeerCheck(room.state, aliveSeer.seatNo, target.seatNo);
        } else {
          room.state.night.seerSubmitted = true;
        }
      }
      const aliveWitch = room.state.seats.find((s) => s.alive && s.role === "WITCH");
      if (aliveWitch && room.state.night && !room.state.night.witchActionDone) {
        submitWitchAction(room.state, aliveWitch.seatNo, "NONE");
      }
      this.checkNightAllDone(room);
    }, waitMs);

    // If Seer is AI and somehow still hasn't checked
    const aliveSeer = state.seats.find((s) => s.alive && s.role === "SEER");
    if (aliveSeer && state.night && !state.night.seerSubmitted && this.isAIControlled(room, aliveSeer.seatNo)) {
      const sRes = await aiDecideSeerCheck(state, aliveSeer, room.byok);
      if (room.aiGeneration !== gen || state.phase !== "NIGHT_WITCH") return;
      submitSeerCheck(state, aliveSeer.seatNo, sRes.targetSeat, sRes.innerThought);
      this.broadcastState(room);
    }

    // If Witch is alive, has potions, and is AI
    const aliveWitch = state.seats.find((s) => s.alive && s.role === "WITCH");
    if (
      aliveWitch &&
      state.night &&
      !state.night.witchActionDone &&
      this.isAIControlled(room, aliveWitch.seatNo)
    ) {
      await sleep(room.skipToEndActive ? 40 : 1200 / state.speedMultiplier);
      if (room.aiGeneration !== gen || state.phase !== "NIGHT_WITCH") return;
      const wRes = await aiDecideWitchAction(state, aliveWitch, room.byok);
      if (room.aiGeneration !== gen || state.phase !== "NIGHT_WITCH") return;
      submitWitchAction(state, aliveWitch.seatNo, wRes.action, wRes.targetSeat, wRes.innerThought);
      this.broadcastState(room);
    }

    this.checkNightAllDone(room);
  }

  private checkNightAllDone(room: RoomRuntime): void {
    const { state } = room;
    if (state.phase !== "NIGHT_WITCH" || !state.night) return;
    if (!state.night.witchActionDone || !state.night.seerSubmitted) return;

    // Respect Anti-Timing-Leak Night Floor (unless skipToEndActive)
    const remainingFloor = room.skipToEndActive
      ? 0
      : Math.max(0, state.night.minEndAt - Date.now());

    if (room.nightFloorTimer) return;
    const gen = room.aiGeneration;
    room.nightFloorTimer = setTimeout(() => {
      room.nightFloorTimer = null;
      if (room.aiGeneration !== gen || room.state.phase !== "NIGHT_WITCH") return;
      resolveNightAndStartDay(room.state);
      this.broadcastState(room);
      this.onPhaseEntered(room);
    }, remainingFloor);
  }

  // ==================== HUNTER ORCHESTRATION ====================

  private async runHunterOrchestration(room: RoomRuntime, gen: number): Promise<void> {
    const { state } = room;
    const hunterSeatNo = state.pendingHunterSeat;
    if (!hunterSeatNo) return;

    if (this.isAIControlled(room, hunterSeatNo)) {
      await sleep(room.skipToEndActive ? 50 : 1500 / state.speedMultiplier);
      if (room.aiGeneration !== gen) return;
      const hunter = getSeat(state, hunterSeatNo);
      const res = await aiDecideHunterShot(state, hunter, room.byok);
      if (room.aiGeneration !== gen) return;
      submitHunterShot(state, hunterSeatNo, res.targetSeat, res.innerThought);
      this.broadcastState(room);
      this.onPhaseEntered(room);
      return;
    }

    const waitMs = Math.max(
      2000,
      (state.phaseDeadlineAt ?? Date.now() + 20000) - Date.now()
    );
    room.phaseTimer = setTimeout(() => {
      if (room.aiGeneration !== gen) return;
      submitHunterShot(room.state, hunterSeatNo, null);
      this.broadcastState(room);
      this.onPhaseEntered(room);
    }, waitMs);
  }

  // ==================== SPEAKING & PACING ORCHESTRATION ====================

  private async runSpeakerTurn(room: RoomRuntime, gen: number): Promise<void> {
    const { state } = room;
    const speakerSeatNo = getCurrentSpeakerSeat(state);
    if (!speakerSeatNo) return;

    const speaker = getSeat(state, speakerSeatNo);
    const mode = state.phase as
      | "DAY_SPEAKING"
      | "PK_SPEAKING"
      | "FIRST_NIGHT_LAST_WORDS"
      | "EXILE_LAST_WORDS";

    if (this.isAIControlled(room, speakerSeatNo)) {
      state.typingSeat = speakerSeatNo;
      this.broadcastState(room);

      const res = await aiGenerateDaySpeech(state, speaker, mode, room.byok);
      if (room.aiGeneration !== gen) return;

      if (res.action === "SELF_DESTRUCT") {
        await sleep(room.skipToEndActive ? 40 : 1000 / state.speedMultiplier);
        if (room.aiGeneration !== gen) return;
        triggerSelfDestruct(state, speakerSeatNo, res.publicSpeech, res.innerThought);
        this.broadcastState(room);
        this.onPhaseEntered(room);
        return;
      }

      // Pacing Controller: Anonymous Mode simulates human typing delay; Named Mode streams chunks!
      if (!room.skipToEndActive) {
        if (state.config.anonymousMode && state.speedMultiplier === 1) {
          const persona = getPersonaById(speaker.personaId);
          const thinkMs = 2000 + Math.random() * 2000;
          const typeMs = (res.publicSpeech.length / Math.max(3.5, persona.speechSpeedCps)) * 1000;
          const totalDelay = Math.min(11_000, Math.max(2500, thinkMs + typeMs));
          await sleep(totalDelay);
          if (room.aiGeneration !== gen) return;
        } else {
          // Stream chunks for lively visual reading in non-anonymous mode
          const chunks = res.publicSpeech.match(/.{1,6}/g) ?? [res.publicSpeech];
          const intervalMs = Math.max(18, Math.round(48 / state.speedMultiplier));
          for (const chunk of chunks) {
            if (room.aiGeneration !== gen) return;
            this.io.to(state.roomCode).emit("game:streamChunk", {
              seatNo: speakerSeatNo,
              chunk,
              done: false,
            });
            await sleep(intervalMs);
          }
          this.io.to(state.roomCode).emit("game:streamChunk", {
            seatNo: speakerSeatNo,
            chunk: "",
            done: true,
          });
        }
      }

      if (room.aiGeneration !== gen) return;
      const prevPhase = state.phase;
      submitSpeech(
        state,
        speakerSeatNo,
        res.publicSpeech,
        true,
        res.innerThought,
        res.beliefUpdate
      );
      this.broadcastState(room);
      await this.handleAfterSpeechTurn(room, speakerSeatNo, res.publicSpeech, prevPhase);
      return;
    }

    // Human speaker: start turn timeout -> AI hot-takeover on AFK
    const waitMs = Math.max(
      3000,
      (state.phaseDeadlineAt ?? Date.now() + 60000) - Date.now()
    );
    room.phaseTimer = setTimeout(() => {
      if (room.aiGeneration !== gen) return;
      if (room.humanSpokeInCurrentTurn) {
        // Already typed something, just finish turn
        const prevPhase = room.state.phase;
        submitSpeech(room.state, speakerSeatNo, "", true);
        this.broadcastState(room);
        void this.handleAfterSpeechTurn(room, speakerSeatNo, "", prevPhase);
      } else {
        // AFK / disconnected -> hot AI takeover!
        speaker.aiTakeover = true;
        this.io.to(room.state.roomCode).emit("room:toast", {
          type: "warn",
          message: room.state.config.anonymousMode
            ? `${speakerSeatNo}号 思考超时，系统已接管继续发言`
            : `${speakerSeatNo}号（${speaker.nickname}）超时未发言，AI 已自动热托管`,
        });
        this.broadcastState(room);
        void this.runSpeakerTurn(room, gen);
      }
    }, waitMs);
  }

  private async handleAfterSpeechTurn(
    room: RoomRuntime,
    speakerSeatNo: number,
    speechText: string,
    prevPhase: string
  ): Promise<void> {
    const { state } = room;

    // Low-cost urgent wolf self-destruct fast-check on high-stakes reveals
    const stillInterruptible =
      state.phase === "FIRST_NIGHT_LAST_WORDS" ||
      state.phase === "DAY_SPEAKING" ||
      state.phase === "PK_SPEAKING";

    if (
      stillInterruptible &&
      !room.skipToEndActive &&
      speechText &&
      /(预言家|查杀|女巫|银水|猎人)/.test(speechText)
    ) {
      const aliveAIWolves = state.seats.filter(
        (s) =>
          s.alive &&
          s.role === "WOLF" &&
          s.seatNo !== speakerSeatNo &&
          this.isAIControlled(room, s.seatNo)
      );
      if (aliveAIWolves.length > 0) {
        const checker = aliveAIWolves[Math.floor(Math.random() * aliveAIWolves.length)];
        const gen = room.aiGeneration;
        const fastRes = await aiCheckUrgentWolfSelfDestruct(
          state,
          checker,
          `${speakerSeatNo}号在${prevPhase}发言说：“${speechText.slice(0, 120)}”`,
          room.byok
        );
        if (room.aiGeneration !== gen) return;
        if (fastRes.shouldSelfDestruct && checker.alive) {
          triggerSelfDestruct(
            state,
            checker.seatNo,
            fastRes.finalWords,
            fastRes.innerThought
          );
          this.broadcastState(room);
          this.onPhaseEntered(room);
          return;
        }
      }
    }

    this.onPhaseEntered(room);
  }

  // ==================== VOTING ORCHESTRATION ====================

  private async runVoteOrchestration(room: RoomRuntime, gen: number): Promise<void> {
    const { state } = room;
    room.aiVotesInFlight = true;
    room.voteDeadlineReached = false;

    const waitMs = Math.max(
      2000,
      (state.phaseDeadlineAt ?? Date.now() + 20000) - Date.now()
    );
    room.phaseTimer = setTimeout(() => {
      if (room.aiGeneration !== gen) return;
      if (room.state.phase !== "VOTE_MAIN" && room.state.phase !== "VOTE_PK") return;
      room.voteDeadlineReached = true;
      // Do NOT chop in-flight AI votes into accidental abstentions!
      // If AI votes are still finishing, wait up to a hard safety ceiling (+14s) for them to land.
      if (room.aiVotesInFlight) {
        room.phaseTimer = setTimeout(() => {
          if (room.aiGeneration !== gen) return;
          if (room.state.phase !== "VOTE_MAIN" && room.state.phase !== "VOTE_PK") return;
          room.aiVotesInFlight = false;
          resolveVotes(room.state);
          this.broadcastState(room);
          this.onPhaseEntered(room);
        }, 14_000);
        return;
      }
      resolveVotes(room.state);
      this.broadcastState(room);
      this.onPhaseEntered(room);
    }, waitMs);

    const aiVoters = state.eligibleVoters.filter((seatNo) =>
      this.isAIControlled(room, seatNo)
    );

    try {
      // Run AI voting decisions in parallel via fast non-thinking channel
      await Promise.all(
        aiVoters.map(async (seatNo, idx) => {
          const stagger = room.skipToEndActive
            ? 20
            : (300 + idx * 250) / state.speedMultiplier;
          await sleep(stagger);
          if (room.aiGeneration !== gen) return;
          if (state.phase !== "VOTE_MAIN" && state.phase !== "VOTE_PK") return;
          const voter = getSeat(state, seatNo);
          const res = await aiDecideVote(state, voter, room.byok);
          if (room.aiGeneration !== gen) return;
          if (state.phase !== "VOTE_MAIN" && state.phase !== "VOTE_PK") return;
          submitVote(state, seatNo, res.targetSeat, res.innerThought);
          this.broadcastState(room);
        })
      );
    } finally {
      if (room.aiGeneration === gen) {
        room.aiVotesInFlight = false;
        if (room.voteDeadlineReached) {
          if (room.state.phase === "VOTE_MAIN" || room.state.phase === "VOTE_PK") {
            resolveVotes(room.state);
            this.broadcastState(room);
            this.onPhaseEntered(room);
          }
        } else {
          this.checkVoteCompletion(room);
        }
      }
    }
  }

  private checkVoteCompletion(room: RoomRuntime): void {
    const { state } = room;
    if (state.phase !== "VOTE_MAIN" && state.phase !== "VOTE_PK") return;
    const allVoted = state.eligibleVoters.every((seatNo) =>
      Object.prototype.hasOwnProperty.call(state.voteBallots, seatNo)
    );
    if (allVoted) {
      const gen = room.aiGeneration;
      setTimeout(() => {
        if (room.aiGeneration !== gen) return;
        if (room.state.phase !== "VOTE_MAIN" && room.state.phase !== "VOTE_PK") return;
        resolveVotes(room.state);
        this.broadcastState(room);
        this.onPhaseEntered(room);
      }, room.skipToEndActive ? 30 : 700 / state.speedMultiplier);
    }
  }
}
