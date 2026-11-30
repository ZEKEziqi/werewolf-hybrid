"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  ClipboardList,
  Eye,
  EyeOff,
  FastForward,
  MessageSquare,
  Moon,
  RotateCcw,
  Shield,
  SkipForward,
  Sparkles,
} from "lucide-react";
import {
  ROLE_LABELS,
  type ProjectedEvent,
  type ProjectedGameState,
} from "@/shared/types/game";
import { RoundTable, type SeatNote } from "@/components/RoundTable";
import { NotepadPanel } from "@/components/NotepadPanel";
import { ActionConsole } from "@/components/ActionConsole";
import { NativeModal } from "@/components/NativeModal";
import { RulesModal } from "@/components/RulesModal";
import { LocalSoloEngine } from "@/lib/localSoloEngine";
import { loadDemoLaunchConfig } from "@/lib/localReplayStore";
import { getSavedNickname } from "@/lib/socket";

export default function LocalSoloPlayPage() {
  const [state, setState] = useState<ProjectedGameState | null>(null);
  const [streamBubble, setStreamBubble] = useState<{ seatNo: number; text: string } | null>(
    null
  );
  const [toast, setToast] = useState<{ type: string; message: string } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, SeatNote>>({});
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [runNonce, setRunNonce] = useState(0);

  const engineRef = useRef<LocalSoloEngine | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const savedCfg = loadDemoLaunchConfig();
    const nickname = savedCfg?.nickname || getSavedNickname() || "旅人";
    const anonymousMode = savedCfg?.anonymousMode ?? false;
    const byok = savedCfg?.byok ?? null;

    setNotes({});
    setStreamBubble(null);

    const engine = new LocalSoloEngine(
      { nickname, anonymousMode, byok },
      {
        onState: (next) => {
          setState(next);
          setStreamBubble(null);
        },
        onStreamChunk: (p) => {
          if (p.done) {
            setStreamBubble(null);
            return;
          }
          setStreamBubble((prev) =>
            prev && prev.seatNo === p.seatNo
              ? { seatNo: p.seatNo, text: prev.text + p.chunk }
              : { seatNo: p.seatNo, text: p.chunk }
          );
        },
        onToast: (t) => {
          setToast(t);
          setTimeout(() => setToast(null), 3500);
        },
      }
    );

    engineRef.current = engine;
    engine.start();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [runNonce]);

  useEffect(() => {
    if (!state?.phaseDeadlineAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((state.phaseDeadlineAt! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [state?.phaseDeadlineAt]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state?.events.length, streamBubble?.text]);

  if (!state) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#101526] px-6 py-4 text-sm text-slate-300">
          <Moon className="h-5 w-5 animate-pulse text-amber-400" />
          正在本地初始化 9 人暗夜圆桌...
        </div>
      </main>
    );
  }

  const isNight = state.phase === "NIGHT_WOLF" || state.phase === "NIGHT_WITCH";
  const getSeatLabel = (seatNo: number | null) => {
    if (!seatNo) return "系统法官";
    const s = state.seats[seatNo - 1];
    return s ? `${seatNo}号 · ${s.displayName}` : `${seatNo}号`;
  };

  const renderEventCard = (ev: ProjectedEvent) => {
    const isWolfChat = ev.type === "WOLF_CHAT";
    const isSystem =
      ev.type === "SYSTEM" ||
      ev.type === "DEATH_ANNOUNCE" ||
      ev.type === "GAME_OVER" ||
      ev.type === "VOTE" ||
      ev.type === "HUNTER_SHOT" ||
      ev.type === "SELF_DESTRUCT";
    const isPrivateSkill = ev.type === "NIGHT_ACTION";

    if (isSystem) {
      const accent =
        ev.type === "SELF_DESTRUCT"
          ? "border-red-500/50 bg-red-950/50 text-red-100"
          : ev.type === "GAME_OVER"
            ? "border-amber-400/60 bg-amber-950/40 text-amber-100"
            : ev.type === "DEATH_ANNOUNCE"
              ? "border-orange-500/40 bg-orange-950/30 text-orange-100"
              : ev.type === "VOTE"
                ? "border-indigo-500/40 bg-indigo-950/35 text-indigo-100"
                : "border-slate-800/90 bg-slate-900/60 text-slate-300";

      return (
        <div
          key={ev.seq}
          className={`rounded-xl border px-3.5 py-2 text-xs leading-relaxed whitespace-pre-line ${accent}`}
        >
          {ev.publicText}
          {ev.innerThought && (
            <div className="mt-2 rounded-lg border border-purple-500/35 bg-purple-950/50 px-2.5 py-1.5 text-[11px] text-purple-200">
              💭 <strong>隐藏内心 OS：</strong>
              {ev.innerThought}
            </div>
          )}
        </div>
      );
    }

    if (isPrivateSkill) {
      return (
        <div
          key={ev.seq}
          className="rounded-xl border border-sky-500/35 bg-sky-950/35 px-3.5 py-2 text-xs text-sky-100"
        >
          <span className="mr-1.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
            {ev.visibility === "WOLF" ? "狼队情报" : "私密技能"}
          </span>
          {ev.publicText}
          {ev.innerThought && (
            <div className="mt-1.5 rounded-lg border border-purple-500/35 bg-purple-950/50 px-2.5 py-1.5 text-[11px] text-purple-200">
              💭 <strong>内心 OS：</strong>
              {ev.innerThought}
            </div>
          )}
        </div>
      );
    }

    const actor = ev.actorSeat ? state.seats[ev.actorSeat - 1] : null;
    const isMe = actor?.isMe ?? false;

    return (
      <div
        key={ev.seq}
        className={`rounded-2xl border p-3 ${
          isWolfChat
            ? "border-red-500/40 bg-red-950/30"
            : isMe
              ? "border-amber-500/40 bg-amber-950/20"
              : "border-slate-800 bg-[#12182b]"
        }`}
      >
        <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-bold ${
                isWolfChat
                  ? "bg-red-600 text-white"
                  : isMe
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-800 text-slate-200"
              }`}
            >
              {ev.actorSeat}
            </span>
            <span className="font-semibold text-slate-100">
              {getSeatLabel(ev.actorSeat)}
            </span>
            {isWolfChat && (
              <span className="rounded bg-red-600/30 px-1.5 py-0.5 text-[10px] font-bold text-red-200">
                🩸 夜间密聊
              </span>
            )}
            {ev.type === "LAST_WORDS" && (
              <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200">
                🕊️ 遗言
              </span>
            )}
            {actor?.role && (state.godViewActive || state.phase === "GAME_OVER") && (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">
                {ROLE_LABELS[actor.role]}
              </span>
            )}
          </div>
          <span className="font-mono text-[10px] text-slate-500">D{ev.day}</span>
        </div>

        <p className="text-sm leading-relaxed text-slate-100">{ev.publicText}</p>

        {ev.innerThought && (
          <div className="mt-2.5 rounded-xl border border-purple-500/40 bg-purple-950/50 px-3 py-2 text-xs leading-relaxed text-purple-100">
            <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-300">
              💭 AI 隐藏内心 OS
            </div>
            {ev.innerThought}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`flex h-dvh flex-col overflow-hidden transition-colors duration-700 ${
        isNight
          ? "bg-[radial-gradient(ellipse_at_top,_rgba(79,70,229,0.22),_#090b12_55%)]"
          : "bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.14),_#090b12_55%)]"
      }`}
    >
      {/* Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0b0e18]/90 px-3 py-2.5 backdrop-blur sm:px-5">
        <div className="flex items-center gap-2.5">
          <Link
            href="/"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-slate-100"
            title="返回大厅"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
              纯前端单机试玩
            </span>
            <span className="text-xs text-slate-400">
              模型：{state.hasCustomModel ? state.customModelLabel : "内置规则演示引擎"}
            </span>
            {state.config.anonymousMode && (
              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                <EyeOff className="h-3 w-3" />
                匿名局
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 transition hover:border-amber-400 hover:text-amber-200"
            title="查看 9 人预女猎规则与角色技能"
          >
            <BookOpen className="h-3.5 w-3.5 text-amber-400" />
            <span>规则</span>
          </button>

          <button
            type="button"
            onClick={() => setRunNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:border-amber-400 hover:text-amber-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重开一局
          </button>

          {state.me.mySeatNo && state.me.myRole && (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-1 text-xs font-bold text-amber-200">
              <Shield className="h-3.5 w-3.5 text-amber-400" />
              {state.me.mySeatNo}号 · {ROLE_LABELS[state.me.myRole]}
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 lg:hidden"
          >
            <ClipboardList className="h-3.5 w-3.5 text-amber-400" />
            记牌/票型
          </button>
        </div>
      </header>

      {/* Spectator Toolbar when human is eliminated */}
      {state.canToggleGodView && state.phase !== "GAME_OVER" && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-purple-500/30 bg-purple-950/45 px-4 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-purple-200">
            <Sparkles className="h-4 w-4 text-amber-400" />
            你已出局，已解锁上帝全知视角与倍速观战！
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                engineRef.current?.handleSpectatorControl({ godView: !state.godViewActive })
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                state.godViewActive
                  ? "border-purple-400 bg-purple-500 text-white"
                  : "border-purple-500/40 bg-slate-900 text-purple-200"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              上帝视角：{state.godViewActive ? "开" : "关"}
            </button>
            {([1, 2, 5] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() =>
                  engineRef.current?.handleSpectatorControl({ speedMultiplier: spd })
                }
                className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-1 font-mono font-bold ${
                  state.speedMultiplier === spd
                    ? "border-amber-400 bg-amber-500 text-slate-950"
                    : "border-slate-700 bg-slate-900 text-slate-300"
                }`}
              >
                <FastForward className="h-3 w-3" />
                {spd}x
              </button>
            ))}
            <button
              type="button"
              onClick={() => engineRef.current?.handleSpectatorControl({ skipToEnd: true })}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-400"
            >
              <SkipForward className="h-3.5 w-3.5" />
              极速结算
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-amber-400/50 bg-slate-950/95 px-4 py-2 text-xs font-semibold text-amber-200 shadow-2xl">
          {toast.message}
        </div>
      )}

      {/* Main 3-Column Workspace */}
      <div className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-12 lg:gap-4 lg:p-4">
        <section className="flex flex-col justify-center lg:col-span-4">
          <RoundTable
            state={state}
            secondsLeft={secondsLeft}
            notes={notes}
            selectedSeat={selectedSeat}
            onSelectSeat={setSelectedSeat}
          />
        </section>

        <section className="flex min-h-0 flex-col gap-3 lg:col-span-5">
          <div className="scroller flex-1 space-y-2.5 overflow-y-auto rounded-2xl border border-slate-800/90 bg-[#0c101d]/90 p-3.5">
            {state.events.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
                <MessageSquare className="mb-2 h-8 w-8 text-slate-700" />
                <p>正在发牌入夜...</p>
              </div>
            ) : (
              state.events.map(renderEventCard)
            )}

            {streamBubble && (
              <div className="rounded-2xl border border-amber-400/50 bg-[#151c33] p-3">
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 font-bold text-slate-950">
                    {streamBubble.seatNo}
                  </span>
                  {getSeatLabel(streamBubble.seatNo)}
                  <span className="animate-pulse text-[10px]">发言中...</span>
                </div>
                <p className="text-sm leading-relaxed text-slate-100">
                  {streamBubble.text}
                  <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-amber-400 align-middle" />
                </p>
              </div>
            )}

            {state.typingSeat && !streamBubble && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-xs text-slate-400">
                <span className="inline-block h-2 w-2 animate-ping rounded-full bg-amber-400" />
                {getSeatLabel(state.typingSeat)} 正在组织语言输入中...
              </div>
            )}

            <div ref={feedEndRef} />
          </div>

          <ActionConsole
            state={state}
            isHost={true}
            replayHref={state.matchId ? `/local-replay?id=${state.matchId}` : null}
            onFillAI={() => {}}
            onToggleAnonymous={() => {}}
            onStartGame={() => {}}
            onReclaimControl={() => engineRef.current?.handleReclaimControl()}
            onWolfChat={(t) => engineRef.current?.handleWolfChat(t)}
            onWolfKill={(target) => engineRef.current?.handleWolfKill(target)}
            onSeerCheck={(target) => engineRef.current?.handleSeerCheck(target)}
            onWitchAction={(a, target) => engineRef.current?.handleWitchAction(a, target)}
            onSpeak={(t, done) => engineRef.current?.handleSpeak(t, done)}
            onVote={(target) => engineRef.current?.handleVote(target)}
            onHunterShoot={(target) => engineRef.current?.handleHunterShoot(target)}
            onSelfDestruct={(w) => engineRef.current?.handleSelfDestruct(w)}
          />
        </section>

        <aside className="hidden min-h-0 lg:col-span-3 lg:block">
          <NotepadPanel
            state={state}
            notes={notes}
            onChangeNote={(seatNo, note) =>
              setNotes((prev) => ({ ...prev, [seatNo]: note }))
            }
            highlightedSeat={selectedSeat}
          />
        </aside>
      </div>

      <NativeModal
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        title="记牌器与历史票型账本"
      >
        <div className="h-[62dvh]">
          <NotepadPanel
            state={state}
            notes={notes}
            onChangeNote={(seatNo, note) =>
              setNotes((prev) => ({ ...prev, [seatNo]: note }))
            }
            highlightedSeat={selectedSeat}
          />
        </div>
      </NativeModal>
      <RulesModal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        highlightRole={state.me.myRole}
      />
    </div>
  );
}
