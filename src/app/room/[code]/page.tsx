"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  FastForward,
  MessageSquare,
  Moon,
  Shield,
  SkipForward,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  getOrCreateSessionId,
  getSavedNickname,
  getSocket,
} from "@/lib/socket";
import { PERSONAS } from "@/shared/personas";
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

export default function RoomTheaterPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: roomCode } = use(params);
  const [state, setState] = useState<ProjectedGameState | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: string; message: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // Streaming AI chunk buffer (named mode)
  const [streamBubble, setStreamBubble] = useState<{ seatNo: number; text: string } | null>(
    null
  );

  // Live countdown
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const clockOffsetRef = useRef(0);

  // Personal notepad persisted per room
  const [notes, setNotes] = useState<Record<number, SeatNote>>({});
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  // Lobby seat config modal
  const [seatConfigSeatNo, setSeatConfigSeatNo] = useState<number | null>(null);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  // Load persisted notes for this room
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`werewolf_notes_${roomCode}`);
      if (raw) setNotes(JSON.parse(raw));
    } catch {}
  }, [roomCode]);

  const handleUpdateNote = (seatNo: number, note: SeatNote) => {
    setNotes((prev) => {
      const next = { ...prev, [seatNo]: note };
      try {
        window.localStorage.setItem(`werewolf_notes_${roomCode}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // Connect & auto-join room
  useEffect(() => {
    const saved = getSavedNickname();
    const nick = saved || `旅人${Math.floor(100 + Math.random() * 900)}`;
    const sessionId = getOrCreateSessionId();
    const socket = getSocket();

    const doJoin = () => {
      socket.emit("room:join", { roomCode, nickname: nick, sessionId }, (res) => {
        if (!res.ok) {
          setJoinError(res.error || "无法加入该房间");
        } else {
          setJoinError(null);
        }
      });
    };

    const onState = (next: ProjectedGameState) => {
      clockOffsetRef.current = next.serverNow - Date.now();
      setState(next);
      setStreamBubble(null);
    };

    const onToast = (t: { type: string; message: string }) => {
      setToast(t);
      setTimeout(() => setToast(null), 4000);
    };

    const onChunk = (p: { seatNo: number; chunk: string; done: boolean }) => {
      if (p.done) {
        setStreamBubble(null);
        return;
      }
      setStreamBubble((prev) =>
        prev && prev.seatNo === p.seatNo
          ? { seatNo: p.seatNo, text: prev.text + p.chunk }
          : { seatNo: p.seatNo, text: p.chunk }
      );
    };

    socket.on("room:state", onState);
    socket.on("room:toast", onToast);
    socket.on("game:streamChunk", onChunk);
    socket.on("connect", doJoin);

    if (socket.connected) {
      doJoin();
    }

    return () => {
      socket.off("room:state", onState);
      socket.off("room:toast", onToast);
      socket.off("game:streamChunk", onChunk);
      socket.off("connect", doJoin);
    };
  }, [roomCode]);

  // Countdown tick
  useEffect(() => {
    if (!state?.phaseDeadlineAt) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const serverNowEst = Date.now() + clockOffsetRef.current;
      const diff = Math.max(0, Math.ceil((state.phaseDeadlineAt! - serverNowEst) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [state?.phaseDeadlineAt]);

  // Auto-scroll timeline on new events or streaming chunks
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [state?.events.length, streamBubble?.text]);

  const sessionId = typeof window !== "undefined" ? getOrCreateSessionId() : "";
  const isHost = useMemo(() => {
    if (!state) return false;
    return state.seats.some((s) => s.isMe && s.isHost);
  }, [state]);

  const isNight = state?.phase === "NIGHT_WOLF" || state?.phase === "NIGHT_WITCH";

  const emitWithToast = <T,>(
    event: string,
    payload: T
  ) => {
    const socket = getSocket();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (socket as any).emit(event, payload, (res?: { ok: boolean; error?: string }) => {
      if (res && !res.ok && res.error) {
        setToast({ type: "error", message: res.error });
        setTimeout(() => setToast(null), 3500);
      }
    });
  };

  const handleCopyInvite = () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    navigator.clipboard?.writeText(`来暗夜圆桌玩一局真人+AI狼人杀！房间号：${roomCode} 链接：${url}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSelectSeat = (seatNo: number) => {
    setSelectedSeat(seatNo);
    if (state?.phase === "LOBBY") {
      setSeatConfigSeatNo(seatNo);
    }
  };

  // ==================== ERROR / LOADING STATES ====================
  if (joinError) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-[#101526] p-6">
          <h1 className="text-lg font-bold text-red-300">无法进入房间 {roomCode}</h1>
          <p className="mt-2 text-sm text-slate-400">{joinError}</p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            <ArrowLeft className="h-4 w-4" />
            返回大厅重新建房
          </Link>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-[#101526] px-6 py-4 text-sm text-slate-300">
          <Moon className="h-5 w-5 animate-pulse text-amber-400" />
          正在连接暗夜圆桌房间 {roomCode}...
        </div>
      </main>
    );
  }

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

    // Speech / Last Words / Wolf Chat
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

        {/* Inner OS revealed in God View or Game Over */}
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
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-extrabold tracking-wider text-amber-200">
                #{state.roomCode}
              </span>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-amber-400"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copied ? "已复制邀请" : "邀请好友"}
              </button>
              {state.config.anonymousMode && (
                <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                  <EyeOff className="h-3 w-3" />
                  匿名局
                </span>
              )}
            </div>
          </div>
        </div>

        {/* My Role Badge + Rules Guide + Mobile Notepad Trigger */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400 hover:text-amber-200"
            title="查看 9 人预女猎规则与角色技能"
          >
            <BookOpen className="h-3.5 w-3.5 text-amber-400" />
            <span>规则</span>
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

      {/* Spectator God-View & Speed Toolbar (ONLY unlocked when zero alive humans remain) */}
      {state.canToggleGodView && state.phase !== "GAME_OVER" && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-purple-500/30 bg-purple-950/45 px-4 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-purple-200">
            <Sparkles className="h-4 w-4 text-amber-400" />
            场上已无存活真人，已解锁上帝全知视角与倍速观战！
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                emitWithToast("game:spectatorControl", {
                  roomCode,
                  sessionId,
                  godView: !state.godViewActive,
                })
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
                  emitWithToast("game:spectatorControl", {
                    roomCode,
                    sessionId,
                    speedMultiplier: spd,
                  })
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
              onClick={() =>
                emitWithToast("game:spectatorControl", {
                  roomCode,
                  sessionId,
                  skipToEnd: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-400"
            >
              <SkipForward className="h-3.5 w-3.5" />
              极速结算
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-amber-400/50 bg-slate-950/95 px-4 py-2 text-xs font-semibold text-amber-200 shadow-2xl">
          {toast.message}
        </div>
      )}

      {/* Main 3-Column Responsive Workspace */}
      <div className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-12 lg:gap-4 lg:p-4">
        {/* Left Column: Round Table (Desktop) / Compact 3x3 Grid (Mobile) */}
        <section className="flex flex-col justify-center lg:col-span-4">
          <RoundTable
            state={state}
            secondsLeft={secondsLeft}
            notes={notes}
            selectedSeat={selectedSeat}
            onSelectSeat={handleSelectSeat}
          />
          {!state.canToggleGodView && state.me.mySeatNo && !state.seats[state.me.mySeatNo - 1]?.alive && (
            <div className="mt-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-center text-[11px] text-slate-400">
              你已出局。因场上仍有存活真人，为防场外通牌当前保持迷雾旁观；全员结算后将解锁全底牌与 AI 内心 OS。
            </div>
          )}
        </section>

        {/* Center Column: Structured Timeline Feed + Bottom Action Console */}
        <section className="flex min-h-0 flex-col gap-3 lg:col-span-5">
          <div className="scroller flex-1 space-y-2.5 overflow-y-auto rounded-2xl border border-slate-800/90 bg-[#0c101d]/90 p-3.5">
            {state.events.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
                <MessageSquare className="mb-2 h-8 w-8 text-slate-700" />
                <p>房间已就绪。等待房主补满 AI 或好友入座后即可开局。</p>
              </div>
            ) : (
              state.events.map(renderEventCard)
            )}

            {/* Live AI streaming speech preview (Named Mode) */}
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

            {/* Anonymous / Thinking Indicator */}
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
            isHost={isHost}
            onFillAI={() => emitWithToast("room:fillAI", { roomCode, sessionId })}
            onToggleAnonymous={() =>
              emitWithToast("room:updateSettings", {
                roomCode,
                sessionId,
                config: { anonymousMode: !state.config.anonymousMode },
              })
            }
            onStartGame={() => emitWithToast("room:start", { roomCode, sessionId })}
            onReclaimControl={() =>
              emitWithToast("room:reclaimControl", { roomCode, sessionId })
            }
            onWolfChat={(text) =>
              emitWithToast("game:wolfChat", { roomCode, sessionId, text })
            }
            onWolfKill={(targetSeat) =>
              emitWithToast("game:wolfKill", { roomCode, sessionId, targetSeat })
            }
            onSeerCheck={(targetSeat) =>
              emitWithToast("game:seerCheck", { roomCode, sessionId, targetSeat })
            }
            onWitchAction={(action, targetSeat) =>
              emitWithToast("game:witchAction", {
                roomCode,
                sessionId,
                action,
                targetSeat,
              })
            }
            onSpeak={(text, finishTurn) =>
              emitWithToast("game:speak", { roomCode, sessionId, text, finishTurn })
            }
            onVote={(targetSeat) =>
              emitWithToast("game:vote", { roomCode, sessionId, targetSeat })
            }
            onHunterShoot={(targetSeat) =>
              emitWithToast("game:hunterShoot", { roomCode, sessionId, targetSeat })
            }
            onSelfDestruct={(finalWords) =>
              emitWithToast("game:selfDestruct", { roomCode, sessionId, finalWords })
            }
          />
        </section>

        {/* Right Column: Personal Notepad & Objective Vote Ledger (Desktop) */}
        <aside className="hidden min-h-0 lg:col-span-3 lg:block">
          <NotepadPanel
            state={state}
            notes={notes}
            onChangeNote={handleUpdateNote}
            highlightedSeat={selectedSeat}
          />
        </aside>
      </div>

      {/* Mobile H5 Drawer Modal for Notepad & Vote Ledger */}
      <NativeModal
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        title="记牌器与历史票型账本"
      >
        <div className="h-[62dvh]">
          <NotepadPanel
            state={state}
            notes={notes}
            onChangeNote={handleUpdateNote}
            highlightedSeat={selectedSeat}
          />
        </div>
      </NativeModal>

      {/* Lobby Seat Configuration Modal */}
      <NativeModal
        open={seatConfigSeatNo !== null && state.phase === "LOBBY"}
        onClose={() => setSeatConfigSeatNo(null)}
        title={seatConfigSeatNo ? `配置 ${seatConfigSeatNo}号 座位` : "配置座位"}
      >
        {seatConfigSeatNo && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  emitWithToast("room:configureSeat", {
                    roomCode,
                    sessionId,
                    seatNo: seatConfigSeatNo,
                    action: "TAKE_SEAT",
                  });
                  setSeatConfigSeatNo(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 font-bold text-slate-950 hover:bg-amber-400"
              >
                <UserPlus className="h-3.5 w-3.5" />
                我坐到 {seatConfigSeatNo}号
              </button>

              {isHost && (
                <button
                  type="button"
                  onClick={() => {
                    emitWithToast("room:configureSeat", {
                      roomCode,
                      sessionId,
                      seatNo: seatConfigSeatNo,
                      action: "CLEAR_SEAT",
                    });
                    setSeatConfigSeatNo(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-semibold text-slate-300 hover:bg-slate-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  清空留给真人好友
                </button>
              )}
            </div>

            {isHost && (
              <div>
                <div className="mb-2 font-semibold text-purple-200">
                  或为此席位指派 AI 性格人设：
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PERSONAS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        emitWithToast("room:configureSeat", {
                          roomCode,
                          sessionId,
                          seatNo: seatConfigSeatNo,
                          action: "SET_AI",
                          personaId: p.id,
                        });
                        setSeatConfigSeatNo(null);
                      }}
                      className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-left transition hover:border-purple-400"
                    >
                      <div className="flex items-center gap-1.5 font-bold text-slate-100">
                        <Bot className="h-3.5 w-3.5 text-purple-400" />
                        {p.name}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{p.tagline}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </NativeModal>
      <RulesModal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        highlightRole={state.me.myRole}
      />
    </div>
  );
}
