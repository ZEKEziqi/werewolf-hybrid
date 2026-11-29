"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bot,
  Crosshair,
  Eye,
  Flame,
  FlaskConical,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Vote,
} from "lucide-react";
import type { ProjectedGameState } from "@/shared/types/game";
import { ROLE_LABELS } from "@/shared/types/game";
import { NativeModal } from "./NativeModal";

interface ActionConsoleProps {
  state: ProjectedGameState;
  isHost: boolean;
  replayHref?: string | null;
  onFillAI: () => void;
  onToggleAnonymous: () => void;
  onStartGame: () => void;
  onReclaimControl: () => void;
  onWolfChat: (text: string) => void;
  onWolfKill: (targetSeat: number | null) => void;
  onSeerCheck: (targetSeat: number) => void;
  onWitchAction: (action: "NONE" | "SAVE" | "POISON", targetSeat?: number) => void;
  onSpeak: (text: string, finishTurn: boolean) => void;
  onVote: (targetSeat: number | null) => void;
  onHunterShoot: (targetSeat: number | null) => void;
  onSelfDestruct: (finalWords: string) => void;
}

export function ActionConsole(props: ActionConsoleProps) {
  const { state, isHost } = props;
  const mySeatNo = state.me.mySeatNo;
  const mySeat = mySeatNo ? state.seats[mySeatNo - 1] : null;
  const myRole = state.me.myRole;
  const isAlive = mySeat?.alive ?? false;

  const [speechText, setSpeechText] = useState("");
  const [wolfChatText, setWolfChatText] = useState("");
  const [poisonMode, setPoisonMode] = useState(false);
  const [selfDestructOpen, setSelfDestructOpen] = useState(false);
  const [selfDestructWords, setSelfDestructWords] = useState("");

  const canSelfDestructNow =
    isAlive &&
    myRole === "WOLF" &&
    (state.phase === "FIRST_NIGHT_LAST_WORDS" ||
      state.phase === "DAY_SPEAKING" ||
      state.phase === "PK_SPEAKING");

  const isMySpeakTurn =
    mySeatNo !== null &&
    state.currentSpeakerSeat === mySeatNo &&
    (state.phase === "DAY_SPEAKING" ||
      state.phase === "PK_SPEAKING" ||
      state.phase === "FIRST_NIGHT_LAST_WORDS" ||
      state.phase === "EXILE_LAST_WORDS");

  const aliveSeats = state.seats.filter((s) => s.alive);
  const seerCheckedToday = state.me.seerChecks.some((c) => c.day === state.day);

  // ==================== LOBBY ====================
  if (state.phase === "LOBBY") {
    const occupiedCount = state.seats.filter((s) => s.occupied).length;
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#101526] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-amber-100">
              房间准备中（已入座 {occupiedCount} / 9）
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              点击任意圆桌座位可换座；房主可点击空位/AI位切换 6 大 AI 人设，或直接一键补满开局。
            </p>
          </div>
          {isHost ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={props.onToggleAnonymous}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  state.config.anonymousMode
                    ? "border-indigo-400 bg-indigo-500/20 text-indigo-100"
                    : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                }`}
              >
                匿名模式：{state.config.anonymousMode ? "已开启" : "已关闭"}
              </button>
              <button
                type="button"
                onClick={props.onFillAI}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/50 bg-purple-600/20 px-3.5 py-2 text-xs font-semibold text-purple-100 hover:bg-purple-600/35"
              >
                <Bot className="h-3.5 w-3.5" />
                一键补满 AI
              </button>
              <button
                type="button"
                onClick={props.onStartGame}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-slate-950 shadow hover:brightness-110"
              >
                <Play className="h-3.5 w-3.5" />
                开始发牌
              </button>
            </div>
          ) : (
            <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-slate-400">
              等待房主开始游戏...
            </span>
          )}
        </div>
      </div>
    );
  }

  // ==================== GAME OVER ====================
  if (state.phase === "GAME_OVER") {
    return (
      <div className="rounded-2xl border border-purple-500/40 bg-gradient-to-r from-purple-950/60 via-[#101526] to-amber-950/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" />
              <h3 className="text-base font-extrabold text-amber-100">
                {state.winner === "GOOD" ? "好人阵营获胜！" : "狼人阵营获胜！"}
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-300">{state.winReason}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(props.replayHref || state.matchId) && (
              <Link
                href={props.replayHref || `/replay/${state.matchId}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-purple-500 px-4 py-2 text-xs font-bold text-white shadow hover:bg-purple-400"
              >
                <Eye className="h-3.5 w-3.5" />
                打开全景内心 OS 复盘页
              </Link>
            )}
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              返回大厅
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ==================== AI TAKEOVER BANNER ====================
  const takeoverBanner = mySeat?.aiTakeover ? (
    <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-950/40 px-3.5 py-2 text-xs text-amber-200">
      <span>因超时/断线，AI 正在为你热托管操作。</span>
      <button
        type="button"
        onClick={props.onReclaimControl}
        className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-300"
      >
        <RotateCcw className="h-3 w-3" />
        立即接回控制
      </button>
    </div>
  ) : null;

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#101526] p-3.5 sm:p-4">
      {takeoverBanner}

      {/* NIGHT_WOLF: Wolf encrypted chat + kill vote */}
      {state.phase === "NIGHT_WOLF" && isAlive && myRole === "WOLF" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-red-300">
              🩸 狼队加密夜聊 & 落刀（队友：{state.me.wolfTeammates.map((n) => `${n}号`).join("、")}）
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!wolfChatText.trim()) return;
              props.onWolfChat(wolfChatText);
              setWolfChatText("");
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              maxLength={140}
              value={wolfChatText}
              onChange={(e) => setWolfChatText(e.target.value)}
              placeholder="与 AI 狼队友商量战术（例：我明早悍跳查杀3号，今晚刀6）..."
              className="w-full rounded-xl border border-red-900/70 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-red-400 focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-xl bg-red-600/80 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-500"
            >
              密聊
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400">确认今晚刀口：</span>
            {aliveSeats.map((s) => {
              const chosen = state.me.wolfNightVotes?.[mySeatNo!] === s.seatNo;
              const votersForTarget = Object.entries(state.me.wolfNightVotes ?? {})
                .filter(([, target]) => target === s.seatNo)
                .map(([voter]) => voter);
              return (
                <button
                  key={s.seatNo}
                  type="button"
                  onClick={() => props.onWolfKill(s.seatNo)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    chosen
                      ? "border-red-400 bg-red-600 text-white"
                      : votersForTarget.length > 0
                        ? "border-red-500/60 bg-red-950/50 text-red-100 hover:border-red-400"
                        : "border-slate-700 bg-slate-900 text-slate-200 hover:border-red-500/60"
                  }`}
                >
                  <span>刀 {s.seatNo}号</span>
                  {votersForTarget.length > 0 && (
                    <span className="rounded bg-black/35 px-1 font-mono text-[10px] text-amber-200">
                      {votersForTarget.join(",")}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => props.onWolfKill(null)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                state.me.wolfNightVotes?.[mySeatNo!] === null
                  ? "border-amber-400 bg-amber-500/30 text-amber-100"
                  : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
              }`}
            >
              <span>空刀</span>
              {Object.entries(state.me.wolfNightVotes ?? {}).some(([, t]) => t === null) && (
                <span className="rounded bg-black/35 px-1 font-mono text-[10px] text-amber-200">
                  {Object.entries(state.me.wolfNightVotes ?? {})
                    .filter(([, t]) => t === null)
                    .map(([v]) => v)
                    .join(",")}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* SEER CHECK (parallel during NIGHT_WOLF & NIGHT_WITCH) */}
      {(state.phase === "NIGHT_WOLF" || state.phase === "NIGHT_WITCH") &&
        isAlive &&
        myRole === "SEER" && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-sky-300">
              🔮 预言家夜间查验
              {seerCheckedToday ? "（今晚已查验完毕，请等待天亮）" : "（选择一名存活玩家查验阵营）"}
            </div>
            {!seerCheckedToday && (
              <div className="flex flex-wrap gap-1.5">
                {aliveSeats
                  .filter((s) => s.seatNo !== mySeatNo)
                  .map((s) => (
                    <button
                      key={s.seatNo}
                      type="button"
                      onClick={() => props.onSeerCheck(s.seatNo)}
                      className="rounded-lg border border-sky-500/40 bg-sky-950/50 px-3 py-1.5 text-xs font-bold text-sky-100 hover:bg-sky-600 hover:text-white"
                    >
                      查验 {s.seatNo}号
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

      {/* NIGHT_WITCH: Witch Action */}
      {state.phase === "NIGHT_WITCH" && isAlive && myRole === "WITCH" && state.me.witchInfo && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-bold text-purple-300">
              <FlaskConical className="h-4 w-4" />
              女巫夜间用药
            </span>
            <span className="text-slate-400">
              解药：{state.me.witchInfo.antidoteAvailable ? "可用" : "已耗尽"} · 毒药：
              {state.me.witchInfo.poisonAvailable ? "可用" : "已耗尽"}
            </span>
          </div>

          <p className="rounded-lg bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
            {state.me.witchInfo.antidoteAvailable
              ? state.me.witchInfo.tonightWolfTarget !== null
                ? `今晚倒牌的是【${state.me.witchInfo.tonightWolfTarget}号】${
                    state.me.witchInfo.tonightWolfTarget === mySeatNo
                      ? state.day === 1
                        ? "（是你自己，首夜允许自救）"
                        : "（是你自己，次夜起不可自救）"
                      : ""
                  }。`
                : "今晚无人被狼人袭击（空刀）。"
              : "你的解药已用完，本夜无法得知狼刀目标。"}
          </p>

          {!poisonMode ? (
            <div className="flex flex-wrap gap-2">
              {state.me.witchInfo.antidoteAvailable &&
                state.me.witchInfo.tonightWolfTarget !== null &&
                (state.day === 1 || state.me.witchInfo.tonightWolfTarget !== mySeatNo) && (
                  <button
                    type="button"
                    onClick={() => props.onWitchAction("SAVE")}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    🧪 使用解药救 {state.me.witchInfo.tonightWolfTarget}号
                  </button>
                )}
              {state.me.witchInfo.poisonAvailable && (
                <button
                  type="button"
                  onClick={() => setPoisonMode(true)}
                  className="rounded-xl border border-purple-500/60 bg-purple-600/25 px-3.5 py-2 text-xs font-bold text-purple-100 hover:bg-purple-600/45"
                >
                  ☠️ 使用毒药...
                </button>
              )}
              <button
                type="button"
                onClick={() => props.onWitchAction("NONE")}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                不用药，跳过
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-xs text-purple-200">选择要毒杀的目标：</div>
              <div className="flex flex-wrap gap-1.5">
                {aliveSeats
                  .filter((s) => s.seatNo !== mySeatNo)
                  .map((s) => (
                    <button
                      key={s.seatNo}
                      type="button"
                      onClick={() => {
                        setPoisonMode(false);
                        props.onWitchAction("POISON", s.seatNo);
                      }}
                      className="rounded-lg border border-purple-500/50 bg-purple-950/60 px-3 py-1.5 text-xs font-bold text-purple-100 hover:bg-purple-600"
                    >
                      毒杀 {s.seatNo}号
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => setPoisonMode(false)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-400"
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* NIGHT WAITING FOR OTHER ROLES */}
      {(state.phase === "NIGHT_WOLF" || state.phase === "NIGHT_WITCH") &&
        !(
          (state.phase === "NIGHT_WOLF" && isAlive && myRole === "WOLF") ||
          (isAlive && myRole === "SEER") ||
          (state.phase === "NIGHT_WITCH" && isAlive && myRole === "WITCH")
        ) && (
          <div className="py-1 text-center text-xs text-indigo-200/80">
            🌙 夜幕深沉，各阵营正在隐秘行动中，请静待天亮...
          </div>
        )}

      {/* HUNTER SHOT */}
      {(state.phase === "HUNTER_NIGHT_SHOT" || state.phase === "HUNTER_EXILE_SHOT") && (
        <div>
          {state.pendingHunterSeat === mySeatNo ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <Crosshair className="h-4 w-4" />
                你发动了猎人技能！请选择开枪带走的目标：
              </div>
              <div className="flex flex-wrap gap-1.5">
                {aliveSeats
                  .filter((s) => s.seatNo !== mySeatNo)
                  .map((s) => (
                    <button
                      key={s.seatNo}
                      type="button"
                      onClick={() => props.onHunterShoot(s.seatNo)}
                      className="rounded-lg border border-amber-500/60 bg-amber-950/60 px-3 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-500 hover:text-slate-950"
                    >
                      🔫 带走 {s.seatNo}号
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => props.onHunterShoot(null)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  压枪不开
                </button>
              </div>
            </div>
          ) : (
            <div className="py-1 text-center text-xs text-amber-200">
              🔫 等待猎人 {state.pendingHunterSeat}号 决定开枪目标...
            </div>
          )}
        </div>
      )}

      {/* SPEAKING & LAST WORDS */}
      {(state.phase === "DAY_SPEAKING" ||
        state.phase === "PK_SPEAKING" ||
        state.phase === "FIRST_NIGHT_LAST_WORDS" ||
        state.phase === "EXILE_LAST_WORDS") && (
        <div className="space-y-2.5">
          {isMySpeakTurn ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                props.onSpeak(speechText, true);
                setSpeechText("");
              }}
              className="space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-300">
                  🎙️ 现在轮到你（{mySeatNo}号 · {myRole ? ROLE_LABELS[myRole] : ""}）发言！
                </span>
                <span className="text-[11px] text-slate-400">按 Enter 发送并过麦</span>
              </div>
              <textarea
                rows={2}
                maxLength={500}
                value={speechText}
                onChange={(e) => setSpeechText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    props.onSpeak(speechText, true);
                    setSpeechText("");
                  }
                }}
                placeholder="输入你的逻辑推理、站边观点或身份发言..."
                className="w-full resize-none rounded-xl border border-amber-500/50 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!speechText.trim()}
                    onClick={() => {
                      props.onSpeak(speechText, false);
                      setSpeechText("");
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                  >
                    分段发送（继续说）
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {speechText.trim() ? "发送并过麦" : "直接过麦"}
                  </button>
                </div>

                {canSelfDestructNow && (
                  <button
                    type="button"
                    onClick={() => setSelfDestructOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xl border border-red-500/60 bg-red-950/70 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-600 hover:text-white"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    狼人自爆
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-300">
                🎙️ 当前由{" "}
                <strong className="text-amber-300">{state.currentSpeakerSeat}号</strong>{" "}
                发言中（严格麦序制，请先倾听）
              </span>
              {canSelfDestructNow && (
                <button
                  type="button"
                  onClick={() => setSelfDestructOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-500/60 bg-red-950/70 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-600 hover:text-white"
                >
                  <Flame className="h-3.5 w-3.5" />
                  随时自爆打断入夜
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* VOTING */}
      {(state.phase === "VOTE_MAIN" || state.phase === "VOTE_PK") && (
        <div className="space-y-2.5">
          {mySeatNo && state.eligibleVoters.includes(mySeatNo) ? (
            <>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-bold text-amber-300">
                  <Vote className="h-4 w-4" />
                  {state.phase === "VOTE_PK" ? "PK 二次放逐投票" : "放逐投票"}（同时暗投，全员投完亮票）
                </span>
                {state.me.myVoteTarget !== undefined && (
                  <span className="text-emerald-300">
                    已投：{state.me.myVoteTarget !== null ? `${state.me.myVoteTarget}号` : "弃票"}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.pkCandidates.map((seatNo) => {
                  const chosen = state.me.myVoteTarget === seatNo;
                  return (
                    <button
                      key={seatNo}
                      type="button"
                      onClick={() => props.onVote(seatNo)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                        chosen
                          ? "border-amber-400 bg-amber-500 text-slate-950"
                          : "border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400/60"
                      }`}
                    >
                      投 {seatNo}号
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => props.onVote(null)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    state.me.myVoteTarget === null
                      ? "border-indigo-400 bg-indigo-500/30 text-indigo-100"
                      : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  弃票
                </button>
              </div>
            </>
          ) : (
            <div className="py-1 text-center text-xs text-slate-400">
              🗳️ 存活投票者正在暗投中，请稍候亮票...
            </div>
          )}
        </div>
      )}

      {/* Destructive Self-Destruct Confirmation Native <dialog> (autofocus on safe Cancel) */}
      <NativeModal
        open={selfDestructOpen}
        onClose={() => setSelfDestructOpen(false)}
        title="确认发动狼人自爆？"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-950/40 p-3 text-red-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <p className="leading-relaxed">
              自爆后你将<strong>立刻翻牌出局（无遗言）</strong>，立即打断当前白天发言与剩余首夜遗言，跳过投票直接进入黑夜！
            </p>
          </div>

          <div>
            <label className="mb-1 block text-slate-400">留下一句自爆狠话（可选）</label>
            <input
              type="text"
              maxLength={80}
              value={selfDestructWords}
              onChange={(e) => setSelfDestructWords(e.target.value)}
              placeholder="例如：不装了，我自爆吞遗言，黑夜见！"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-red-400 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              autoFocus
              onClick={() => setSelfDestructOpen(false)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              取消（继续潜伏）
            </button>
            <button
              type="button"
              onClick={() => {
                props.onSelfDestruct(selfDestructWords);
                setSelfDestructWords("");
                setSelfDestructOpen(false);
              }}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
            >
              💥 确认自爆
            </button>
          </div>
        </div>
      </NativeModal>
    </div>
  );
}
