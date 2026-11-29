"use client";

import {
  Bot,
  CheckCircle2,
  Crown,
  Flame,
  Moon,
  Skull,
  Sun,
  User,
  WifiOff,
} from "lucide-react";
import {
  PHASE_LABELS,
  ROLE_LABELS,
  type ProjectedGameState,
  type ProjectedSeat,
  type Role,
} from "@/shared/types/game";

export type NoteTagId =
  | ""
  | "SEER"
  | "WITCH"
  | "HUNTER"
  | "VILLAGER"
  | "WOLF"
  | "GOLD"
  | "SILVER"
  | "SUS";

export interface SeatNote {
  tag: NoteTagId;
  memo: string;
}

export const NOTE_TAG_META: Record<
  Exclude<NoteTagId, "">,
  { label: string; short: string; cls: string }
> = {
  SEER: { label: "预言家", short: "预", cls: "bg-sky-500/25 text-sky-200 border-sky-400/50" },
  WITCH: { label: "女巫", short: "女", cls: "bg-purple-500/25 text-purple-200 border-purple-400/50" },
  HUNTER: { label: "猎人", short: "猎", cls: "bg-amber-500/25 text-amber-200 border-amber-400/50" },
  VILLAGER: { label: "平民", short: "民", cls: "bg-slate-600/35 text-slate-200 border-slate-500/50" },
  WOLF: { label: "铁狼", short: "狼", cls: "bg-red-600/30 text-red-200 border-red-500/60" },
  GOLD: { label: "金水", short: "金", cls: "bg-yellow-500/25 text-yellow-200 border-yellow-400/50" },
  SILVER: { label: "银水", short: "银", cls: "bg-emerald-500/25 text-emerald-200 border-emerald-400/50" },
  SUS: { label: "存疑", short: "疑", cls: "bg-orange-500/25 text-orange-200 border-orange-400/50" },
};

const ROLE_BADGE_CLS: Record<Role, string> = {
  WOLF: "bg-red-600/30 text-red-200 border-red-500/50",
  SEER: "bg-sky-500/25 text-sky-200 border-sky-400/50",
  WITCH: "bg-purple-500/25 text-purple-200 border-purple-400/50",
  HUNTER: "bg-amber-500/25 text-amber-200 border-amber-400/50",
  VILLAGER: "bg-slate-700/50 text-slate-200 border-slate-500/40",
};

interface RoundTableProps {
  state: ProjectedGameState;
  secondsLeft: number | null;
  notes: Record<number, SeatNote>;
  selectedSeat: number | null;
  onSelectSeat: (seatNo: number) => void;
}

export function RoundTable({
  state,
  secondsLeft,
  notes,
  selectedSeat,
  onSelectSeat,
}: RoundTableProps) {
  const isNight = state.phase === "NIGHT_WOLF" || state.phase === "NIGHT_WITCH";

  const renderSeatCard = (seat: ProjectedSeat, compact = false) => {
    const note = notes[seat.seatNo];
    const tagInfo = note?.tag ? NOTE_TAG_META[note.tag] : null;
    const isSelected = selectedSeat === seat.seatNo;
    const isPk = state.pkCandidates.includes(seat.seatNo) && (state.phase === "PK_SPEAKING" || state.phase === "VOTE_PK");

    return (
      <button
        key={seat.seatNo}
        type="button"
        onClick={() => onSelectSeat(seat.seatNo)}
        className={`relative flex flex-col items-center rounded-xl border text-left transition ${
          compact ? "px-1.5 py-2" : "w-[96px] xl:w-[104px] px-2 py-2"
        } ${
          !seat.alive
            ? "border-slate-800/80 bg-slate-950/75 opacity-60 grayscale-[40%]"
            : seat.isSpeaking
              ? "speaker-pulse border-amber-400 bg-amber-950/40"
              : isSelected
                ? "border-indigo-400 bg-indigo-950/50"
                : seat.isMe
                  ? "border-amber-500/50 bg-[#151b2f]"
                  : "border-slate-800 bg-[#121729]/95 hover:border-slate-600"
        }`}
      >
        {/* Top badges: Seat number + Status */}
        <div className="flex w-full items-center justify-between gap-1">
          <span
            className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
              seat.isSpeaking
                ? "bg-amber-400 text-slate-950"
                : seat.isMe
                  ? "bg-amber-500/30 text-amber-200"
                  : "bg-slate-800 text-slate-300"
            }`}
          >
            {seat.seatNo}
          </span>

          <div className="flex items-center gap-0.5">
            {seat.isHost && <Crown className="h-3 w-3 text-amber-400" />}
            {!seat.connected && seat.occupied && (
              <WifiOff className="h-3 w-3 text-rose-400" />
            )}
            {seat.hasVoted && (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            )}
            {isPk && (
              <span className="rounded bg-rose-500/30 px-1 text-[9px] font-bold text-rose-200">
                PK
              </span>
            )}
            {tagInfo && (
              <span
                className={`rounded border px-1 text-[10px] font-bold leading-4 ${tagInfo.cls}`}
                title={`我的标记：${tagInfo.label}`}
              >
                {tagInfo.short}
              </span>
            )}
          </div>
        </div>

        {/* Name & AI/Human indicator (redacted in anonymous mode!) */}
        <div className="mt-1.5 flex w-full items-center justify-center gap-1 overflow-hidden">
          {seat.isAI === true && <Bot className="h-3 w-3 shrink-0 text-purple-400" />}
          {seat.isAI === false && seat.occupied && (
            <User className="h-3 w-3 shrink-0 text-sky-400" />
          )}
          <span className="truncate text-[11px] font-medium text-slate-100">
            {seat.displayName}
          </span>
        </div>

        {/* Role badge (only when visible: own / fellow wolf / godView / gameOver) */}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
          {seat.isMe && (
            <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-semibold text-amber-300">
              你
            </span>
          )}
          {seat.role && (
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                ROLE_BADGE_CLS[seat.role]
              }`}
            >
              {ROLE_LABELS[seat.role]}
            </span>
          )}
          {seat.aiTakeover && (
            <span className="rounded bg-orange-500/25 px-1 py-0.5 text-[9px] text-orange-200">
              托管
            </span>
          )}
        </div>

        {/* Typing indicator */}
        {seat.isTyping && seat.alive && (
          <div className="mt-1 flex items-center gap-0.5 text-[10px] text-amber-300">
            <span className="animate-pulse">正在发言...</span>
          </div>
        )}

        {/* Dead overlay stamp */}
        {!seat.alive && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/45">
            <span className="inline-flex items-center gap-1 -rotate-12 rounded border border-red-500/60 bg-red-950/90 px-1.5 py-0.5 text-[10px] font-bold text-red-200 shadow">
              {seat.deathReason === "SELF_DESTRUCT" ? (
                <Flame className="h-3 w-3" />
              ) : (
                <Skull className="h-3 w-3" />
              )}
              {seat.deathReason === "SELF_DESTRUCT"
                ? "自爆"
                : seat.deathReason === "EXILE"
                  ? "放逐"
                  : seat.deathReason === "HUNTER_SHOT"
                    ? "枪杀"
                    : `D${seat.deathDay ?? ""}出局`}
            </span>
          </div>
        )}
      </button>
    );
  };

  return (
    <div className="w-full">
      {/* Desktop Circular Tabletop Ring (lg+) */}
      <div className="relative mx-auto hidden aspect-square w-full max-w-[435px] items-center justify-center lg:flex">
        {/* Outer Table Rim */}
        <div
          className={`absolute inset-11 rounded-full border-2 transition-colors duration-700 ${
            isNight
              ? "border-indigo-500/35 bg-[radial-gradient(circle,_rgba(67,56,202,0.22)_0%,_rgba(15,20,38,0.92)_72%)] shadow-[0_0_50px_rgba(99,102,241,0.18)]"
              : "border-amber-500/35 bg-[radial-gradient(circle,_rgba(245,158,11,0.16)_0%,_rgba(18,22,38,0.94)_72%)] shadow-[0_0_50px_rgba(245,158,11,0.14)]"
          }`}
        />

        {/* Center Phase Emblem */}
        <div className="relative z-10 flex flex-col items-center px-6 text-center">
          <div
            className={`mb-2 flex h-12 w-12 items-center justify-center rounded-full border ${
              isNight
                ? "border-indigo-400/50 bg-indigo-950/80 text-indigo-200"
                : "border-amber-400/50 bg-amber-950/70 text-amber-300"
            }`}
          >
            {isNight ? <Moon className="h-6 w-6" /> : <Sun className="h-6 w-6" />}
          </div>
          <div className="text-xs font-bold tracking-wider text-slate-300">
            {state.day > 0 ? `第 ${state.day} 天` : "准备中"}
          </div>
          <div className="mt-0.5 text-sm font-extrabold text-amber-100">
            {PHASE_LABELS[state.phase]}
          </div>
          {secondsLeft !== null && (
            <div
              className={`mt-2 rounded-full px-3 py-0.5 font-mono text-xs font-bold ${
                secondsLeft <= 10
                  ? "bg-red-500/25 text-red-200"
                  : "bg-slate-800/90 text-amber-200"
              }`}
            >
              ⏱ {secondsLeft}s
            </div>
          )}
          {state.currentSpeakerSeat && (
            <div className="mt-1.5 text-[11px] text-amber-300">
              🎙️ {state.currentSpeakerSeat}号 麦上发言
            </div>
          )}
        </div>

        {/* 9 Seats around circle */}
        {state.seats.map((seat, idx) => {
          const angleDeg = -90 + idx * 40; // 360 / 9 = 40 deg
          const rad = (angleDeg * Math.PI) / 180;
          const radiusPct = 44;
          const left = 50 + radiusPct * Math.cos(rad);
          const top = 50 + radiusPct * Math.sin(rad);
          return (
            <div
              key={seat.seatNo}
              style={{ left: `${left}%`, top: `${top}%` }}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
            >
              {renderSeatCard(seat, false)}
            </div>
          );
        })}
      </div>

      {/* Mobile & Tablet Compact 3x3 Grid (<lg) */}
      <div className="lg:hidden">
        <div className="mb-2 flex items-center justify-between rounded-xl border border-slate-800 bg-[#101526] px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-100">
            {isNight ? (
              <Moon className="h-4 w-4 text-indigo-400" />
            ) : (
              <Sun className="h-4 w-4 text-amber-400" />
            )}
            <span>
              {state.day > 0 ? `D${state.day} · ` : ""}
              {PHASE_LABELS[state.phase]}
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            {state.currentSpeakerSeat && (
              <span className="text-amber-300">🎙️ {state.currentSpeakerSeat}号</span>
            )}
            {secondsLeft !== null && (
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-amber-200">
                {secondsLeft}s
              </span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {state.seats.map((seat) => renderSeatCard(seat, true))}
        </div>
      </div>
    </div>
  );
}
