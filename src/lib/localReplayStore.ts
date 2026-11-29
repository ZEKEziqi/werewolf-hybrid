"use client";

import type {
  AuthoritativeGameState,
  BYOKConfig,
  DeathReason,
  Role,
} from "@/shared/types/game";

export interface LocalReplaySeat {
  seatNo: number;
  nickname: string;
  anonymousAlias: string;
  isAI: boolean;
  personaName: string | null;
  modelName: string | null;
  role: Role;
  aliveAtEnd: boolean;
  deathDay: number | null;
  deathReason: DeathReason | null;
}

export interface LocalReplayEvent {
  id: string;
  seq: number;
  day: number;
  phase: string;
  type: string;
  actorSeat: number | null;
  targetSeat: number | null;
  visibility: string;
  publicText: string | null;
  innerThought: string | null;
  beliefJson: string | null;
}

export interface LocalReplayMatch {
  id: string;
  roomCode: string;
  anonymousMode: boolean;
  winner: string | null;
  winReason: string | null;
  totalDays: number;
  finishedAt: string;
  seats: LocalReplaySeat[];
  events: LocalReplayEvent[];
}

const REPLAYS_KEY = "werewolf_static_replays_v1";
const DEMO_CFG_KEY = "werewolf_static_demo_cfg_v1";

export interface DemoLaunchConfig {
  nickname: string;
  anonymousMode: boolean;
  byok: BYOKConfig | null;
}

export function saveDemoLaunchConfig(cfg: DemoLaunchConfig): void {
  if (typeof window === "undefined") return;
  try {
    // Store in sessionStorage so API key stays only in the active tab session
    window.sessionStorage.setItem(DEMO_CFG_KEY, JSON.stringify(cfg));
  } catch {}
}

export function loadDemoLaunchConfig(): DemoLaunchConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DEMO_CFG_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DemoLaunchConfig;
  } catch {
    return null;
  }
}

export function listLocalReplays(): LocalReplayMatch[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(REPLAYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalReplayMatch[]) : [];
  } catch {
    return [];
  }
}

export function getLocalReplayById(id: string): LocalReplayMatch | null {
  return listLocalReplays().find((m) => m.id === id) ?? null;
}

export function saveLocalReplay(state: AuthoritativeGameState): LocalReplayMatch | null {
  if (typeof window === "undefined" || !state.matchId) return null;
  const record: LocalReplayMatch = {
    id: state.matchId,
    roomCode: state.roomCode,
    anonymousMode: state.config.anonymousMode,
    winner: state.winner,
    winReason: state.winReason,
    totalDays: state.day,
    finishedAt: new Date().toISOString(),
    seats: state.seats.map((s) => ({
      seatNo: s.seatNo,
      nickname: s.nickname || `玩家${s.seatNo}`,
      anonymousAlias: s.anonymousAlias,
      isAI: s.isAI,
      personaName: s.personaName,
      modelName: s.modelName,
      role: s.role ?? "VILLAGER",
      aliveAtEnd: s.alive,
      deathDay: s.deathDay,
      deathReason: s.deathReason,
    })),
    events: state.events.map((e) => ({
      id: `${state.matchId}_${e.seq}`,
      seq: e.seq,
      day: e.day,
      phase: e.phase,
      type: e.type,
      actorSeat: e.actorSeat,
      targetSeat: e.targetSeat,
      visibility: e.visibility,
      publicText: e.publicText,
      innerThought: e.innerThought ?? null,
      beliefJson: e.beliefUpdate ? JSON.stringify(e.beliefUpdate) : null,
    })),
  };

  try {
    const existing = listLocalReplays().filter((m) => m.id !== record.id);
    const next = [record, ...existing].slice(0, 15);
    window.localStorage.setItem(REPLAYS_KEY, JSON.stringify(next));
  } catch {}
  return record;
}
