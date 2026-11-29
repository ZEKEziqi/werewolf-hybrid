"use client";

import { useState } from "react";
import { ClipboardList, ScrollText } from "lucide-react";
import type { ProjectedGameState } from "@/shared/types/game";
import { NOTE_TAG_META, type NoteTagId, type SeatNote } from "./RoundTable";

interface NotepadPanelProps {
  state: ProjectedGameState;
  notes: Record<number, SeatNote>;
  onChangeNote: (seatNo: number, note: SeatNote) => void;
  highlightedSeat?: number | null;
}

const TAG_ORDER: NoteTagId[] = [
  "",
  "SEER",
  "WITCH",
  "HUNTER",
  "GOLD",
  "SILVER",
  "VILLAGER",
  "SUS",
  "WOLF",
];

export function NotepadPanel({
  state,
  notes,
  onChangeNote,
  highlightedSeat,
}: NotepadPanelProps) {
  const [tab, setTab] = useState<"NOTES" | "LEDGER">("NOTES");

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-800/90 bg-[#101526]/90">
      {/* Header Tabs */}
      <div className="flex border-b border-slate-800 p-1.5">
        <button
          type="button"
          onClick={() => setTab("NOTES")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            tab === "NOTES"
              ? "bg-amber-500/20 text-amber-200"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <ClipboardList className="h-3.5 w-3.5" />
          个人标身份记牌器
        </button>
        <button
          type="button"
          onClick={() => setTab("LEDGER")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            tab === "LEDGER"
              ? "bg-indigo-500/20 text-indigo-200"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <ScrollText className="h-3.5 w-3.5" />
          票型与伤亡账本
        </button>
      </div>

      {/* Tab Body */}
      <div className="scroller flex-1 overflow-y-auto p-3">
        {tab === "NOTES" ? (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500">
              仅你个人可见，标记会自动同步到圆桌头像角标。
            </p>
            {state.seats.map((seat) => {
              const cur = notes[seat.seatNo] ?? { tag: "", memo: "" };
              return (
                <div
                  key={seat.seatNo}
                  className={`rounded-xl border p-2 transition ${
                    highlightedSeat === seat.seatNo
                      ? "border-amber-400/60 bg-amber-950/20"
                      : "border-slate-800/80 bg-slate-950/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-200">
                      {seat.seatNo}号 · {seat.displayName}
                      {!seat.alive && (
                        <span className="ml-1 text-[10px] text-rose-400">(出局)</span>
                      )}
                    </span>
                    <select
                      aria-label={`${seat.seatNo}号身份标记`}
                      value={cur.tag}
                      onChange={(e) =>
                        onChangeNote(seat.seatNo, {
                          ...cur,
                          tag: e.target.value as NoteTagId,
                        })
                      }
                      className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200 focus:border-amber-400 focus:outline-none"
                    >
                      {TAG_ORDER.map((t) => (
                        <option key={t || "empty"} value={t}>
                          {t ? NOTE_TAG_META[t].label : "未标记"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    maxLength={60}
                    value={cur.memo}
                    onChange={(e) =>
                      onChangeNote(seat.seatNo, { ...cur, memo: e.target.value })
                    }
                    placeholder="速记逻辑、金水关系或发言漏洞..."
                    className="mt-1.5 w-full rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-indigo-400 focus:outline-none"
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {/* Deaths */}
            <div>
              <h3 className="mb-2 font-semibold text-amber-200">伤亡时间线</h3>
              {state.ledger.deaths.length === 0 ? (
                <p className="text-slate-500">暂无出局记录</p>
              ) : (
                <ul className="space-y-1.5">
                  {state.ledger.deaths.map((d, i) => (
                    <li
                      key={i}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 text-slate-300"
                    >
                      <span className="font-mono text-amber-400">D{d.day} </span>
                      {d.phase === "NIGHT"
                        ? d.deadSeats.length === 0
                          ? "平安夜，无人倒牌"
                          : `夜间倒牌：${d.deadSeats.map((n) => `${n}号`).join("、")}`
                        : d.selfDestructSeat
                          ? `${d.selfDestructSeat}号 狼人自爆`
                          : d.hunterShotSeat
                            ? `猎人开枪带走 ${d.hunterShotSeat}号`
                            : `${d.exiledSeat}号 被放逐`}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Votes */}
            <div>
              <h3 className="mb-2 font-semibold text-indigo-200">历史投票票型</h3>
              {state.ledger.votes.length === 0 ? (
                <p className="text-slate-500">暂无投票记录</p>
              ) : (
                <div className="space-y-2">
                  {state.ledger.votes.map((v, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="text-indigo-300">
                          第 {v.day} 天 {v.round === "PK" ? "PK投票" : "主轮投票"}
                        </span>
                        <span className="text-amber-300">
                          {v.outcome === "EXILED"
                            ? `放逐 ${v.exiledSeat}号`
                            : v.outcome === "TIE_PK"
                              ? "平票进 PK"
                              : "平安日"}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {Object.entries(v.ballots).map(([voter, target]) => (
                          <span
                            key={voter}
                            className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-slate-300"
                          >
                            {voter}→{target ?? "弃"}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
