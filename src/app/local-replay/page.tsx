"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Bot, Brain, Flame, Skull, Sparkles, User } from "lucide-react";
import { DEATH_REASON_LABELS, ROLE_LABELS } from "@/shared/types/game";
import { getLocalReplayById, type LocalReplayMatch } from "@/lib/localReplayStore";

type FilterMode = "ALL" | "SPEECH" | "WOLF" | "OS" | "SYSTEM";

function LocalReplayContent() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id") || "";
  const [match, setMatch] = useState<LocalReplayMatch | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<FilterMode>("ALL");
  const [dayFilter, setDayFilter] = useState<number | "ALL">("ALL");

  useEffect(() => {
    setMatch(id ? getLocalReplayById(id) : null);
    setLoaded(true);
  }, [id]);

  const days = useMemo(() => {
    if (!match) return [];
    return [...new Set(match.events.map((e) => e.day))].sort((a, b) => a - b);
  }, [match]);

  const filteredEvents = useMemo(() => {
    if (!match) return [];
    return match.events.filter((ev) => {
      if (dayFilter !== "ALL" && ev.day !== dayFilter) return false;
      if (filter === "SPEECH") return ev.type === "SPEECH" || ev.type === "LAST_WORDS";
      if (filter === "WOLF") return ev.visibility === "WOLF";
      if (filter === "OS") return Boolean(ev.innerThought);
      if (filter === "SYSTEM") {
        return (
          ev.type === "VOTE" ||
          ev.type === "NIGHT_ACTION" ||
          ev.type === "DEATH_ANNOUNCE" ||
          ev.type === "HUNTER_SHOT" ||
          ev.type === "SELF_DESTRUCT"
        );
      }
      return true;
    });
  }, [match, filter, dayFilter]);

  if (!loaded) {
    return (
      <main className="flex min-h-dvh items-center justify-center text-sm text-slate-400">
        正在读取本机复盘记录...
      </main>
    );
  }

  if (!match) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-[#101526] p-6 text-center">
          <h1 className="text-lg font-bold text-red-300">未找到该本机复盘记录</h1>
          <p className="mt-2 text-xs text-slate-400">
            纯前端试玩版的复盘仅保存在当前浏览器本地存储中。
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            返回大厅
          </Link>
        </div>
      </main>
    );
  }

  const seatMap = new Map(match.seats.map((s) => [s.seatNo, s]));

  return (
    <main className="min-h-dvh bg-[radial-gradient(ellipse_at_top,_rgba(168,85,247,0.16),_#090b12_55%)] px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回大厅
          </Link>
          <Link
            href="/play"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            再来一局
          </Link>
        </div>

        <section className="rounded-2xl border border-purple-500/35 bg-[#101526]/90 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-400" />
                <h1 className="text-xl font-extrabold text-amber-100 sm:text-2xl">
                  {match.winner === "GOOD" ? "好人阵营获胜" : "狼人阵营屠边获胜"}
                </h1>
                <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-200">
                  本机试玩复盘
                </span>
              </div>
              <p className="mt-1.5 text-sm text-slate-300">{match.winReason}</p>
            </div>
            <div className="text-right font-mono text-xs text-slate-400">
              <div>历时 {match.totalDays} 天</div>
            </div>
          </div>

          <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
            {match.seats.map((s) => (
              <div
                key={s.seatNo}
                className={`rounded-xl border p-3 ${
                  s.role === "WOLF"
                    ? "border-red-500/35 bg-red-950/20"
                    : "border-slate-800 bg-slate-950/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-slate-200">
                      {s.seatNo}
                    </span>
                    <span className="text-xs font-bold text-slate-100">{s.nickname}</span>
                  </div>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                    {ROLE_LABELS[s.role]}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    {s.isAI ? (
                      <>
                        <Bot className="h-3.5 w-3.5 text-purple-400" />
                        AI · {s.personaName || "默认"}
                      </>
                    ) : (
                      <>
                        <User className="h-3.5 w-3.5 text-sky-400" />
                        真人玩家
                      </>
                    )}
                  </span>
                  <span>
                    {s.aliveAtEnd ? (
                      <span className="text-emerald-400">存活至终局</span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-rose-400">
                        {s.deathReason === "SELF_DESTRUCT" ? (
                          <Flame className="h-3 w-3" />
                        ) : (
                          <Skull className="h-3 w-3" />
                        )}
                        D{s.deathDay}{" "}
                        {s.deathReason ? DEATH_REASON_LABELS[s.deathReason] : "出局"}
                      </span>
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-[#0d111f]/90 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["ALL", "全景时间轴"],
                  ["OS", "💭 仅看 AI 内心 OS"],
                  ["WOLF", "🩸 仅看狼队密谋"],
                  ["SPEECH", "🎙️ 白天公开发言"],
                  ["SYSTEM", "🗳️ 技能与票型"],
                ] as const
              ).map(([idKey, label]) => (
                <button
                  key={idKey}
                  type="button"
                  onClick={() => setFilter(idKey)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    filter === idKey
                      ? "bg-purple-500 text-white"
                      : "bg-slate-900 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDayFilter("ALL")}
                className={`rounded-md px-2.5 py-1 text-xs font-mono ${
                  dayFilter === "ALL"
                    ? "bg-amber-500 font-bold text-slate-950"
                    : "bg-slate-900 text-slate-400"
                }`}
              >
                全部
              </button>
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDayFilter(d)}
                  className={`rounded-md px-2.5 py-1 text-xs font-mono ${
                    dayFilter === d
                      ? "bg-amber-500 font-bold text-slate-950"
                      : "bg-slate-900 text-slate-400"
                  }`}
                >
                  D{d}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filteredEvents.map((ev) => {
              const actor = ev.actorSeat ? seatMap.get(ev.actorSeat) : null;
              let beliefObj: Record<string, string> | null = null;
              if (ev.beliefJson) {
                try {
                  beliefObj = JSON.parse(ev.beliefJson);
                } catch {}
              }

              return (
                <article
                  key={ev.id}
                  className={`rounded-xl border p-3.5 ${
                    ev.visibility === "WOLF"
                      ? "border-red-500/35 bg-red-950/20"
                      : ev.type === "NIGHT_ACTION"
                        ? "border-sky-500/30 bg-sky-950/20"
                        : "border-slate-800 bg-slate-950/60"
                  }`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-amber-300">
                        D{ev.day}
                      </span>
                      {actor ? (
                        <span className="font-bold text-slate-100">
                          {actor.seatNo}号 · {actor.nickname}（{ROLE_LABELS[actor.role]} ·{" "}
                          {actor.isAI ? "AI" : "真人"}）
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-400">系统法官</span>
                      )}
                      {ev.visibility === "WOLF" && (
                        <span className="rounded bg-red-600/30 px-1.5 py-0.5 text-[10px] font-bold text-red-200">
                          🩸 狼队密聊
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">#{ev.seq}</span>
                  </div>

                  {ev.publicText && (
                    <p className="text-sm leading-relaxed whitespace-pre-line text-slate-200">
                      {ev.publicText}
                    </p>
                  )}

                  {ev.innerThought && (
                    <div className="mt-2.5 rounded-xl border border-purple-500/45 bg-purple-950/45 p-3 text-xs leading-relaxed text-purple-100">
                      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-purple-300">
                        <Brain className="h-3.5 w-3.5" />
                        当时的真实内心 OS
                      </div>
                      <p>{ev.innerThought}</p>
                      {beliefObj && Object.keys(beliefObj).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-purple-500/25 pt-2">
                          {Object.entries(beliefObj).map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded-md bg-purple-900/60 px-2 py-0.5 text-[10px] text-purple-200"
                            >
                              {k}号: {v}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}

export default function LocalReplayPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center text-sm text-slate-400">
          加载复盘中...
        </main>
      }
    >
      <LocalReplayContent />
    </Suspense>
  );
}
