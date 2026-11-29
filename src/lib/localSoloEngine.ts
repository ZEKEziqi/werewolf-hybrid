"use client";

import { getPersonaById } from "@/shared/personas";
import type {
  AuthoritativeGameState,
  BYOKConfig,
  ProjectedGameState,
} from "@/shared/types/game";
import {
  createRoomState,
  fillEmptySeatsWithAI,
  getSeat,
  lockWolfKillAndEnterWitch,
  resolveNightAndStartDay,
  resolveVotes,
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
import { saveLocalReplay } from "./localReplayStore";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

export interface LocalSoloListeners {
  onState: (state: ProjectedGameState) => void;
  onStreamChunk: (payload: { seatNo: number; chunk: string; done: boolean }) => void;
  onToast: (payload: { type: "info" | "warn" | "error" | "success"; message: string }) => void;
}

/**
 * Pure browser-side controller for the GitHub Pages standalone solo (1 Human + 8 AI) demo.
 * Reuses the exact same deterministic JudgeStateMachine, ViewProjector, and AgentOrchestrator
 * with zero backend server dependency.
 */
export class LocalSoloEngine {
  private state: AuthoritativeGameState;
  private byok: BYOKConfig | null;
  private listeners: LocalSoloListeners;
  private readonly humanSessionId = "local-solo-human";
  private godViewRequested = false;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private nightFloorTimer: ReturnType<typeof setTimeout> | null = null;
  private aiGeneration = 0;
  private wolfChatCountThisNight = 0;
  private aiWolfReevalInFlight = false;
  private wolfHumanChatGraceUntil = 0;
  private aiVotesInFlight = false;
  private voteDeadlineReached = false;
  private humanSpokeInCurrentTurn = false;
  private skipToEndActive = false;
  private persisted = false;
  private disposed = false;

  constructor(
    opts: { nickname: string; anonymousMode: boolean; byok: BYOKConfig | null },
    listeners: LocalSoloListeners
  ) {
    this.byok = opts.byok?.apiKey?.trim() ? opts.byok : null;
    this.listeners = listeners;
    const roomCode = String(Math.floor(100000 + Math.random() * 900000));
    this.state = createRoomState(roomCode, this.humanSessionId, opts.nickname || "旅人", {
      anonymousMode: opts.anonymousMode,
      nightFloorSeconds: 8, // Snappier solo pacing in browser demo
    });
    const modelLabel = resolveLLMConfig(this.byok).model;
    fillEmptySeatsWithAI(this.state, modelLabel);
    const matchId = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    startGame(this.state, matchId);
  }

  public start(): void {
    this.emitState();
    this.onPhaseEntered();
  }

  public dispose(): void {
    this.disposed = true;
    this.aiGeneration += 1;
    this.clearTimers();
  }

  public getRoomCode(): string {
    return this.state.roomCode;
  }

  // ==================== HUMAN ACTIONS ====================

  public handleWolfChat(text: string): void {
    try {
      submitWolfChat(this.state, 1, text);
      this.wolfChatCountThisNight += 1;
      this.wolfHumanChatGraceUntil = Date.now() + 4500;
      this.emitState();
      void this.triggerAIWolfResponseToHuman(this.aiGeneration);
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleWolfKill(targetSeat: number | null): void {
    try {
      submitWolfKillVote(this.state, 1, targetSeat);
      this.emitState();
      this.checkWolfPhaseCompletion();
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleSeerCheck(targetSeat: number): void {
    try {
      submitSeerCheck(this.state, 1, targetSeat);
      this.emitState();
      this.checkNightAllDone();
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleWitchAction(action: "NONE" | "SAVE" | "POISON", targetSeat?: number): void {
    try {
      submitWitchAction(this.state, 1, action, targetSeat);
      this.emitState();
      this.checkNightAllDone();
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleSpeak(text: string, finishTurn: boolean): void {
    try {
      const prevPhase = this.state.phase;
      if (text.trim()) this.humanSpokeInCurrentTurn = true;
      submitSpeech(this.state, 1, text, finishTurn);
      this.emitState();
      if (finishTurn) {
        void this.handleAfterSpeechTurn(1, text, prevPhase);
      }
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleVote(targetSeat: number | null): void {
    try {
      submitVote(this.state, 1, targetSeat);
      this.emitState();
      this.checkVoteCompletion();
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleHunterShoot(targetSeat: number | null): void {
    try {
      submitHunterShot(this.state, 1, targetSeat);
      this.emitState();
      this.onPhaseEntered();
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleSelfDestruct(finalWords: string): void {
    try {
      triggerSelfDestruct(this.state, 1, finalWords);
      this.emitState();
      this.onPhaseEntered();
    } catch (e) {
      this.emitError(e);
    }
  }

  public handleReclaimControl(): void {
    const seat = getSeat(this.state, 1);
    seat.aiTakeover = false;
    this.emitState();
  }

  public handleSpectatorControl(opts: {
    godView?: boolean;
    speedMultiplier?: 1 | 2 | 5;
    skipToEnd?: boolean;
  }): void {
    if (!canViewerUseGodView(this.state)) {
      this.listeners.onToast({ type: "warn", message: "存活时无法开启上帝视角" });
      return;
    }
    if (typeof opts.godView === "boolean") this.godViewRequested = opts.godView;
    if (opts.speedMultiplier) this.state.speedMultiplier = opts.speedMultiplier;
    if (opts.skipToEnd) {
      this.skipToEndActive = true;
      this.state.speedMultiplier = 5;
      this.godViewRequested = true;
      if (this.state.night) this.state.night.minEndAt = Date.now();
      this.checkNightAllDone();
    }
    this.emitState();
  }

  // ==================== INTERNAL ENGINE LOOP ====================

  private emitError(err: unknown): void {
    this.listeners.onToast({
      type: "error",
      message: err instanceof Error ? err.message : "操作失败",
    });
  }

  private clearTimers(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    if (this.nightFloorTimer) {
      clearTimeout(this.nightFloorTimer);
      this.nightFloorTimer = null;
    }
  }

  private emitState(): void {
    if (this.disposed) return;
    const cfg = resolveLLMConfig(this.byok);
    const projected = projectGameState(
      this.state,
      this.humanSessionId,
      this.godViewRequested,
      Boolean(this.byok?.apiKey),
      cfg.model,
      Date.now()
    );
    this.listeners.onState(projected);
  }

  private isAIControlled(seatNo: number): boolean {
    const s = getSeat(this.state, seatNo);
    return s.isAI || s.aiTakeover;
  }

  private onPhaseEntered(): void {
    if (this.disposed) return;
    this.clearTimers();
    this.aiGeneration += 1;
    const gen = this.aiGeneration;
    const { phase } = this.state;

    if (phase === "GAME_OVER") {
      if (!this.persisted) {
        this.persisted = true;
        saveLocalReplay(this.state);
      }
      this.emitState();
      return;
    }

    if (phase === "NIGHT_WOLF") {
      this.wolfChatCountThisNight = 0;
      this.aiWolfReevalInFlight = false;
      this.wolfHumanChatGraceUntil = 0;
      void this.runNightWolf(gen);
      return;
    }
    if (phase === "NIGHT_WITCH") {
      void this.runNightWitch(gen);
      return;
    }
    if (phase === "HUNTER_NIGHT_SHOT" || phase === "HUNTER_EXILE_SHOT") {
      void this.runHunter(gen);
      return;
    }
    if (
      phase === "FIRST_NIGHT_LAST_WORDS" ||
      phase === "DAY_SPEAKING" ||
      phase === "PK_SPEAKING" ||
      phase === "EXILE_LAST_WORDS"
    ) {
      this.humanSpokeInCurrentTurn = false;
      void this.runSpeakerTurn(gen);
      return;
    }
    if (phase === "VOTE_MAIN" || phase === "VOTE_PK") {
      void this.runVotes(gen);
    }
  }

  private async runNightWolf(gen: number): Promise<void> {
    const aliveSeer = this.state.seats.find((s) => s.alive && s.role === "SEER");
    if (aliveSeer && !this.state.night?.seerSubmitted && this.isAIControlled(aliveSeer.seatNo)) {
      void (async () => {
        await sleep(this.skipToEndActive ? 50 : 900 / this.state.speedMultiplier);
        if (this.aiGeneration !== gen || !this.state.night || this.state.night.seerSubmitted) return;
        const res = await aiDecideSeerCheck(this.state, aliveSeer, this.byok);
        if (this.aiGeneration !== gen || !this.state.night || this.state.night.seerSubmitted) return;
        submitSeerCheck(this.state, aliveSeer.seatNo, res.targetSeat, res.innerThought);
        this.emitState();
      })();
    }

    const waitMs = Math.max(2000, (this.state.phaseDeadlineAt ?? Date.now() + 30000) - Date.now());
    this.phaseTimer = setTimeout(() => {
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      lockWolfKillAndEnterWitch(this.state);
      this.emitState();
      this.onPhaseEntered();
    }, waitMs);

    const aliveWolves = this.state.seats.filter((s) => s.alive && s.role === "WOLF");
    const aiWolves = aliveWolves.filter((w) => this.isAIControlled(w.seatNo));
    const hasHumanWolf = aliveWolves.some((w) => !this.isAIControlled(w.seatNo));

    const maxMsgs =
      aliveWolves.length <= 1
        ? 0
        : this.state.day === 1
          ? hasHumanWolf
            ? 1
            : Math.min(aiWolves.length, 2)
          : Math.min(aiWolves.length, 1);

    for (let i = 0; i < maxMsgs; i++) {
      const wolf = aiWolves[i];
      await sleep(this.skipToEndActive ? 40 : (900 + i * 800) / this.state.speedMultiplier);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      const chatRes = await aiGenerateWolfChat(this.state, wolf, this.byok);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      submitWolfChat(this.state, wolf.seatNo, chatRes.chatMessage, chatRes.innerThought);
      this.wolfChatCountThisNight += 1;
      if (chatRes.suggestedKill !== null) {
        submitWolfKillVote(this.state, wolf.seatNo, chatRes.suggestedKill);
      }
      this.emitState();
    }

    for (const wolf of aiWolves) {
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      if (this.state.night && Object.prototype.hasOwnProperty.call(this.state.night.wolfVotes, wolf.seatNo)) {
        continue;
      }
      const voteRes = await aiDecideWolfKill(this.state, wolf, this.byok);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      submitWolfKillVote(this.state, wolf.seatNo, voteRes.targetSeat);
      this.emitState();
    }

    this.checkWolfPhaseCompletion();
  }

  private async triggerAIWolfResponseToHuman(gen: number): Promise<void> {
    if (this.state.phase !== "NIGHT_WOLF" || this.wolfChatCountThisNight >= 6) return;
    const aiWolves = this.state.seats.filter(
      (s) => s.alive && s.role === "WOLF" && this.isAIControlled(s.seatNo)
    );
    if (aiWolves.length === 0) return;

    this.aiWolfReevalInFlight = true;
    try {
      const responder = aiWolves[this.wolfChatCountThisNight % aiWolves.length];
      await sleep(450);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      const res = await aiGenerateWolfChat(this.state, responder, this.byok);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      submitWolfChat(this.state, responder.seatNo, res.chatMessage, res.innerThought);
      this.wolfChatCountThisNight += 1;
      if (res.suggestedKill !== null) submitWolfKillVote(this.state, responder.seatNo, res.suggestedKill);
      this.emitState();

      const others = aiWolves.filter((w) => w.seatNo !== responder.seatNo);
      await Promise.all(
        others.map(async (wolf) => {
          const vr = await aiDecideWolfKill(this.state, wolf, this.byok);
          if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
          submitWolfKillVote(this.state, wolf.seatNo, vr.targetSeat);
        })
      );
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF") return;
      this.emitState();
    } finally {
      if (this.aiGeneration === gen) {
        this.aiWolfReevalInFlight = false;
        this.wolfHumanChatGraceUntil = 0;
        this.checkWolfPhaseCompletion();
      }
    }
  }

  private checkWolfPhaseCompletion(): void {
    if (this.state.phase !== "NIGHT_WOLF" || !this.state.night || this.aiWolfReevalInFlight) return;
    const aliveWolves = this.state.seats.filter((s) => s.alive && s.role === "WOLF");
    const allVoted = aliveWolves.every((w) =>
      Object.prototype.hasOwnProperty.call(this.state.night!.wolfVotes, w.seatNo)
    );
    if (allVoted) {
      const gen = this.aiGeneration;
      const grace = Math.max(0, this.wolfHumanChatGraceUntil - Date.now());
      const delayMs = this.skipToEndActive ? 30 : Math.max(grace, 1000 / this.state.speedMultiplier);
      setTimeout(() => {
        if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WOLF" || this.aiWolfReevalInFlight) return;
        lockWolfKillAndEnterWitch(this.state);
        this.emitState();
        this.onPhaseEntered();
      }, delayMs);
    }
  }

  private async runNightWitch(gen: number): Promise<void> {
    const waitMs = Math.max(2000, (this.state.phaseDeadlineAt ?? Date.now() + 20000) - Date.now());
    this.phaseTimer = setTimeout(() => {
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WITCH") return;
      const aliveSeer = this.state.seats.find((s) => s.alive && s.role === "SEER");
      if (aliveSeer && this.state.night && !this.state.night.seerSubmitted) {
        const target = this.state.seats.find((s) => s.alive && s.seatNo !== aliveSeer.seatNo);
        if (target) submitSeerCheck(this.state, aliveSeer.seatNo, target.seatNo);
        else this.state.night.seerSubmitted = true;
      }
      const aliveWitch = this.state.seats.find((s) => s.alive && s.role === "WITCH");
      if (aliveWitch && this.state.night && !this.state.night.witchActionDone) {
        submitWitchAction(this.state, aliveWitch.seatNo, "NONE");
      }
      this.checkNightAllDone();
    }, waitMs);

    const aliveSeer = this.state.seats.find((s) => s.alive && s.role === "SEER");
    if (aliveSeer && this.state.night && !this.state.night.seerSubmitted && this.isAIControlled(aliveSeer.seatNo)) {
      const sRes = await aiDecideSeerCheck(this.state, aliveSeer, this.byok);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WITCH") return;
      submitSeerCheck(this.state, aliveSeer.seatNo, sRes.targetSeat, sRes.innerThought);
      this.emitState();
    }

    const aliveWitch = this.state.seats.find((s) => s.alive && s.role === "WITCH");
    if (aliveWitch && this.state.night && !this.state.night.witchActionDone && this.isAIControlled(aliveWitch.seatNo)) {
      await sleep(this.skipToEndActive ? 40 : 1000 / this.state.speedMultiplier);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WITCH") return;
      const wRes = await aiDecideWitchAction(this.state, aliveWitch, this.byok);
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WITCH") return;
      submitWitchAction(this.state, aliveWitch.seatNo, wRes.action, wRes.targetSeat, wRes.innerThought);
      this.emitState();
    }

    this.checkNightAllDone();
  }

  private checkNightAllDone(): void {
    if (this.state.phase !== "NIGHT_WITCH" || !this.state.night) return;
    if (!this.state.night.witchActionDone || !this.state.night.seerSubmitted) return;
    const remainingFloor = this.skipToEndActive
      ? 0
      : Math.max(0, this.state.night.minEndAt - Date.now());
    if (this.nightFloorTimer) return;
    const gen = this.aiGeneration;
    this.nightFloorTimer = setTimeout(() => {
      this.nightFloorTimer = null;
      if (this.aiGeneration !== gen || this.state.phase !== "NIGHT_WITCH") return;
      resolveNightAndStartDay(this.state);
      this.emitState();
      this.onPhaseEntered();
    }, remainingFloor);
  }

  private async runHunter(gen: number): Promise<void> {
    const seatNo = this.state.pendingHunterSeat;
    if (!seatNo) return;
    if (this.isAIControlled(seatNo)) {
      await sleep(this.skipToEndActive ? 50 : 1200 / this.state.speedMultiplier);
      if (this.aiGeneration !== gen) return;
      const res = await aiDecideHunterShot(this.state, getSeat(this.state, seatNo), this.byok);
      if (this.aiGeneration !== gen) return;
      submitHunterShot(this.state, seatNo, res.targetSeat, res.innerThought);
      this.emitState();
      this.onPhaseEntered();
      return;
    }
    const waitMs = Math.max(2000, (this.state.phaseDeadlineAt ?? Date.now() + 20000) - Date.now());
    this.phaseTimer = setTimeout(() => {
      if (this.aiGeneration !== gen) return;
      submitHunterShot(this.state, seatNo, null);
      this.emitState();
      this.onPhaseEntered();
    }, waitMs);
  }

  private async runSpeakerTurn(gen: number): Promise<void> {
    const seatNo = getCurrentSpeakerSeat(this.state);
    if (!seatNo) return;
    const speaker = getSeat(this.state, seatNo);
    const mode = this.state.phase as
      | "DAY_SPEAKING"
      | "PK_SPEAKING"
      | "FIRST_NIGHT_LAST_WORDS"
      | "EXILE_LAST_WORDS";

    if (this.isAIControlled(seatNo)) {
      this.state.typingSeat = seatNo;
      this.emitState();
      const res = await aiGenerateDaySpeech(this.state, speaker, mode, this.byok);
      if (this.aiGeneration !== gen) return;

      if (res.action === "SELF_DESTRUCT") {
        await sleep(this.skipToEndActive ? 40 : 900 / this.state.speedMultiplier);
        if (this.aiGeneration !== gen) return;
        triggerSelfDestruct(this.state, seatNo, res.publicSpeech, res.innerThought);
        this.emitState();
        this.onPhaseEntered();
        return;
      }

      if (!this.skipToEndActive) {
        if (this.state.config.anonymousMode && this.state.speedMultiplier === 1) {
          const persona = getPersonaById(speaker.personaId);
          const delay = Math.min(9000, Math.max(2200, 1800 + (res.publicSpeech.length / persona.speechSpeedCps) * 1000));
          await sleep(delay);
          if (this.aiGeneration !== gen) return;
        } else {
          const chunks = res.publicSpeech.match(/.{1,6}/g) ?? [res.publicSpeech];
          const intervalMs = Math.max(16, Math.round(42 / this.state.speedMultiplier));
          for (const chunk of chunks) {
            if (this.aiGeneration !== gen) return;
            this.listeners.onStreamChunk({ seatNo, chunk, done: false });
            await sleep(intervalMs);
          }
          this.listeners.onStreamChunk({ seatNo, chunk: "", done: true });
        }
      }

      if (this.aiGeneration !== gen) return;
      const prevPhase = this.state.phase;
      submitSpeech(this.state, seatNo, res.publicSpeech, true, res.innerThought, res.beliefUpdate);
      this.emitState();
      await this.handleAfterSpeechTurn(seatNo, res.publicSpeech, prevPhase);
      return;
    }

    const waitMs = Math.max(3000, (this.state.phaseDeadlineAt ?? Date.now() + 75000) - Date.now());
    this.phaseTimer = setTimeout(() => {
      if (this.aiGeneration !== gen) return;
      if (this.humanSpokeInCurrentTurn) {
        const prevPhase = this.state.phase;
        submitSpeech(this.state, seatNo, "", true);
        this.emitState();
        void this.handleAfterSpeechTurn(seatNo, "", prevPhase);
      } else {
        speaker.aiTakeover = true;
        this.listeners.onToast({ type: "warn", message: "发言超时，已由 AI 临时接管，可随时点击接回控制权" });
        this.emitState();
        void this.runSpeakerTurn(gen);
      }
    }, waitMs);
  }

  private async handleAfterSpeechTurn(
    speakerSeatNo: number,
    speechText: string,
    prevPhase: string
  ): Promise<void> {
    const stillInterruptible =
      this.state.phase === "FIRST_NIGHT_LAST_WORDS" ||
      this.state.phase === "DAY_SPEAKING" ||
      this.state.phase === "PK_SPEAKING";

    if (
      stillInterruptible &&
      !this.skipToEndActive &&
      speechText &&
      /(预言家|查杀|女巫|银水|猎人)/.test(speechText)
    ) {
      const aliveAIWolves = this.state.seats.filter(
        (s) => s.alive && s.role === "WOLF" && s.seatNo !== speakerSeatNo && this.isAIControlled(s.seatNo)
      );
      if (aliveAIWolves.length > 0) {
        const checker = aliveAIWolves[Math.floor(Math.random() * aliveAIWolves.length)];
        const gen = this.aiGeneration;
        const fastRes = await aiCheckUrgentWolfSelfDestruct(
          this.state,
          checker,
          `${speakerSeatNo}号在${prevPhase}发言说：“${speechText.slice(0, 120)}”`,
          this.byok
        );
        if (this.aiGeneration !== gen) return;
        if (fastRes.shouldSelfDestruct && checker.alive) {
          triggerSelfDestruct(this.state, checker.seatNo, fastRes.finalWords, fastRes.innerThought);
          this.emitState();
          this.onPhaseEntered();
          return;
        }
      }
    }

    this.onPhaseEntered();
  }

  private async runVotes(gen: number): Promise<void> {
    this.aiVotesInFlight = true;
    this.voteDeadlineReached = false;

    const waitMs = Math.max(2000, (this.state.phaseDeadlineAt ?? Date.now() + 20000) - Date.now());
    this.phaseTimer = setTimeout(() => {
      if (this.aiGeneration !== gen) return;
      if (this.state.phase !== "VOTE_MAIN" && this.state.phase !== "VOTE_PK") return;
      this.voteDeadlineReached = true;
      if (this.aiVotesInFlight) {
        this.phaseTimer = setTimeout(() => {
          if (this.aiGeneration !== gen) return;
          if (this.state.phase !== "VOTE_MAIN" && this.state.phase !== "VOTE_PK") return;
          this.aiVotesInFlight = false;
          resolveVotes(this.state);
          this.emitState();
          this.onPhaseEntered();
        }, 14_000);
        return;
      }
      resolveVotes(this.state);
      this.emitState();
      this.onPhaseEntered();
    }, waitMs);

    const aiVoters = this.state.eligibleVoters.filter((n) => this.isAIControlled(n));
    try {
      await Promise.all(
        aiVoters.map(async (seatNo, idx) => {
          await sleep(this.skipToEndActive ? 20 : (250 + idx * 200) / this.state.speedMultiplier);
          if (this.aiGeneration !== gen) return;
          if (this.state.phase !== "VOTE_MAIN" && this.state.phase !== "VOTE_PK") return;
          const res = await aiDecideVote(this.state, getSeat(this.state, seatNo), this.byok);
          if (this.aiGeneration !== gen) return;
          if (this.state.phase !== "VOTE_MAIN" && this.state.phase !== "VOTE_PK") return;
          submitVote(this.state, seatNo, res.targetSeat, res.innerThought);
          this.emitState();
        })
      );
    } finally {
      if (this.aiGeneration === gen) {
        this.aiVotesInFlight = false;
        if (this.voteDeadlineReached) {
          if (this.state.phase === "VOTE_MAIN" || this.state.phase === "VOTE_PK") {
            resolveVotes(this.state);
            this.emitState();
            this.onPhaseEntered();
          }
        } else {
          this.checkVoteCompletion();
        }
      }
    }
  }

  private checkVoteCompletion(): void {
    if (this.state.phase !== "VOTE_MAIN" && this.state.phase !== "VOTE_PK") return;
    const allVoted = this.state.eligibleVoters.every((n) =>
      Object.prototype.hasOwnProperty.call(this.state.voteBallots, n)
    );
    if (allVoted) {
      const gen = this.aiGeneration;
      setTimeout(() => {
        if (this.aiGeneration !== gen) return;
        if (this.state.phase !== "VOTE_MAIN" && this.state.phase !== "VOTE_PK") return;
        resolveVotes(this.state);
        this.emitState();
        this.onPhaseEntered();
      }, this.skipToEndActive ? 30 : 600 / this.state.speedMultiplier);
    }
  }
}
