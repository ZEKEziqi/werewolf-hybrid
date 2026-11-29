"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bot,
  EyeOff,
  History,
  KeyRound,
  Moon,
  Shield,
  Sparkles,
  Swords,
  Users,
  Zap,
} from "lucide-react";
import {
  getOrCreateSessionId,
  getSavedNickname,
  getSocket,
  saveNickname,
  withBasePath,
} from "@/lib/socket";
import { NativeModal } from "@/components/NativeModal";
import type { BYOKConfig } from "@/shared/types/game";

interface ReplayListItem {
  id: string;
  roomCode: string;
  anonymousMode: boolean;
  winner: string | null;
  winReason: string | null;
  totalDays: number;
  finishedAt: string | null;
  seats: Array<{
    seatNo: number;
    nickname: string;
    isAI: boolean;
    role: string;
  }>;
}

export default function LobbyHomePage() {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [anonymousMode, setAnonymousMode] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // BYOK modal state (RAM-only once sent to room)
  const [byokOpen, setByokOpen] = useState(false);
  const [byokBaseUrl, setByokBaseUrl] = useState("https://api.deepseek.com/v1");
  const [byokApiKey, setByokApiKey] = useState("");
  const [byokModel, setByokModel] = useState("deepseek-chat");

  const [replays, setReplays] = useState<ReplayListItem[]>([]);

  useEffect(() => {
    const saved = getSavedNickname();
    if (saved) setNickname(saved);
    fetch(withBasePath("/api/replays"))
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && Array.isArray(d.matches)) {
          setReplays(d.matches);
        }
      })
      .catch(() => {});
  }, []);

  const activeByok: BYOKConfig | null = byokApiKey.trim()
    ? {
        baseUrl: byokBaseUrl.trim() || "https://api.deepseek.com/v1",
        apiKey: byokApiKey.trim(),
        model: byokModel.trim() || "deepseek-chat",
      }
    : null;

  const ensureName = () => {
    const name = nickname.trim() || `旅人${Math.floor(100 + Math.random() * 900)}`;
    setNickname(name);
    saveNickname(name);
    return name;
  };

  const handleCreateRoom = (mode: "SOLO_AI" | "MULTIPLAYER") => {
    setError(null);
    setLoading(mode);
    const name = ensureName();
    const sessionId = getOrCreateSessionId();
    const socket = getSocket();

    socket.emit(
      "room:create",
      {
        nickname: name,
        sessionId,
        mode,
        anonymousMode,
        byok: activeByok,
      },
      (res) => {
        setLoading(null);
        if (!res.ok || !res.roomCode) {
          setError(res.error || "创建房间失败");
          return;
        }
        router.push(`/room/${res.roomCode}`);
      }
    );
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setError("请输入 6 位数字房间号");
      return;
    }
    setError(null);
    setLoading("JOIN");
    const name = ensureName();
    const sessionId = getOrCreateSessionId();
    const socket = getSocket();

    socket.emit(
      "room:join",
      { roomCode: code, nickname: name, sessionId },
      (res) => {
        setLoading(null);
        if (!res.ok) {
          setError(res.error || "无法加入房间");
          return;
        }
        router.push(`/room/${code}`);
      }
    );
  };

  return (
    <main className="relative min-h-dvh overflow-x-hidden bg-[radial-gradient(ellipse_at_top,_rgba(99,102,241,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(245,158,11,0.10),_transparent_50%)] px-4 py-8 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Hero Header */}
        <header className="flex flex-col items-center text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-950/60 px-3.5 py-1 text-xs font-medium text-indigo-200">
            <Moon className="h-3.5 w-3.5 text-amber-400" />
            9人标准预女猎 · 屠边 · 狼队夜聊 · 双层心智 AI
          </div>
          <h1 className="bg-gradient-to-b from-amber-100 via-amber-200 to-amber-500 bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-5xl">
            暗夜圆桌 · 真人+AI 狼人杀
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            1 人随时配 8 AI 秒开，或拉好友进房混排补位。开启「匿名模式」后连 F12 抓包也无法区分真假玩家，赛后解锁全员底牌、狼队密谋与每个 AI 的腹黑内心 OS。
          </p>
        </header>

        {/* Main Action Card */}
        <section className="rounded-2xl border border-slate-800/90 bg-[#101526]/90 p-5 shadow-2xl backdrop-blur sm:p-7">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: Nickname + Mode Settings + Create Buttons */}
            <div className="space-y-5 lg:col-span-7">
              <div>
                <label
                  htmlFor="nickname-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
                >
                  你的玩家昵称（免注册即玩，自动支持断线重连）
                </label>
                <input
                  id="nickname-input"
                  type="text"
                  maxLength={16}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="例如：月下推理家"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
                />
              </div>

              {/* Switches Row */}
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs text-slate-200 transition hover:border-indigo-500/50">
                  <input
                    type="checkbox"
                    checked={anonymousMode}
                    onChange={(e) => setAnonymousMode(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <EyeOff className="h-4 w-4 text-indigo-400" />
                  <span>
                    <strong>匿名盲盒模式</strong>
                    <span className="ml-1 text-slate-400">（隐藏 AI 标签与打字特征）</span>
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => setByokOpen(true)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                    activeByok
                      ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
                      : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-amber-500/40"
                  }`}
                >
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  {activeByok
                    ? `自定义模型：${activeByok.model}`
                    : "自定义模型 Key (可选)"}
                </button>
              </div>

              {/* Primary CTA Buttons */}
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={loading !== null}
                  onClick={() => handleCreateRoom("SOLO_AI")}
                  className="group flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-60"
                >
                  <Zap className="h-4 w-4" />
                  {loading === "SOLO_AI" ? "发牌入夜中..." : "单人秒开（1真人 + 8 AI）"}
                </button>

                <button
                  type="button"
                  disabled={loading !== null}
                  onClick={() => handleCreateRoom("MULTIPLAYER")}
                  className="flex items-center justify-center gap-2.5 rounded-xl border border-indigo-500/50 bg-indigo-600/20 px-5 py-3.5 text-sm font-semibold text-indigo-100 transition hover:bg-indigo-600/35 disabled:opacity-60"
                >
                  <Users className="h-4 w-4 text-indigo-300" />
                  {loading === "MULTIPLAYER" ? "建房中..." : "创建好友房间（AI 补位）"}
                </button>
              </div>

              {error && (
                <p className="rounded-lg border border-red-500/40 bg-red-950/50 px-3.5 py-2 text-xs text-red-200">
                  {error}
                </p>
              )}
            </div>

            {/* Right: Join by Room Code */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 p-5 lg:col-span-5">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                  <Swords className="h-4 w-4 text-amber-400" />
                  加入好友房间
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  输入房主分享的 6 位房间号，空位将由 6 大性格 AI 自动补齐。
                </p>
                <form onSubmit={handleJoinRoom} className="mt-4 flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="6位房间号"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-center font-mono text-base tracking-[0.25em] text-slate-100 placeholder:tracking-normal placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading !== null}
                    className="shrink-0 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
                  >
                    加入
                  </button>
                </form>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-4 text-center text-[11px] text-slate-400">
                <div className="rounded-lg bg-slate-900/70 p-2">
                  <Shield className="mx-auto mb-1 h-4 w-4 text-sky-400" />
                  预·女·猎 + 3民
                </div>
                <div className="rounded-lg bg-slate-900/70 p-2">
                  <Bot className="mx-auto mb-1 h-4 w-4 text-purple-400" />
                  6 大博弈人设
                </div>
                <div className="rounded-lg bg-slate-900/70 p-2">
                  <Sparkles className="mx-auto mb-1 h-4 w-4 text-amber-400" />
                  内心 OS 复盘
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Recent Replays Section */}
        <section className="rounded-2xl border border-slate-800/80 bg-[#0d111f]/80 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <History className="h-4 w-4 text-purple-400" />
              近期完赛全景复盘（含狼聊与 AI 隐藏内心 OS）
            </h2>
            <span className="text-xs text-slate-500">共 {replays.length} 局记录</span>
          </div>

          {replays.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
              暂无已完结对局。点击上方「单人秒开」体验第一局，完赛后即可在这里查看全员底牌与 AI 腹黑内心独白！
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {replays.map((m) => {
                const humanCount = m.seats.filter((s) => !s.isAI).length;
                return (
                  <Link
                    key={m.id}
                    href={`/replay/${m.id}`}
                    className="group rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-purple-500/50 hover:bg-slate-900"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                          m.winner === "GOOD"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-red-500/20 text-red-300"
                        }`}
                      >
                        {m.winner === "GOOD" ? "好人胜利" : "狼人屠边"}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        房号 {m.roomCode} · {m.totalDays}天
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs text-slate-300">
                      {m.winReason || "对局已结束"}
                    </p>
                    <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {humanCount} 真人 + {9 - humanCount} AI
                        {m.anonymousMode ? " · 匿名局" : ""}
                      </span>
                      <span className="font-medium text-purple-300 group-hover:underline">
                        查看内心 OS →
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Native <dialog> BYOK Configuration Modal */}
      <NativeModal
        open={byokOpen}
        onClose={() => setByokOpen(false)}
        title="自定义大模型配置（BYOK · 内存即焚）"
      >
        <div className="space-y-4 text-sm">
          <p className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs leading-relaxed text-emerald-200">
            安全承诺：若留空则自动使用服务端默认模型开箱即玩；若填入你自己的 API Key，它仅驻留在当前房间服务端内存中，对局结束立即销毁，绝不写入数据库或暴露给其他玩家。
          </p>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              API Base URL（兼容 OpenAI 接口规范）
            </label>
            <input
              type="url"
              value={byokBaseUrl}
              onChange={(e) => setByokBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">API Key</label>
            <input
              type="password"
              value={byokApiKey}
              onChange={(e) => setByokApiKey(e.target.value)}
              placeholder="sk-...（留空则使用默认模型）"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">模型名称（Model ID）</label>
            <input
              type="text"
              value={byokModel}
              onChange={(e) => setByokModel(e.target.value)}
              placeholder="deepseek-chat / gpt-4o-mini / qwen-plus"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setByokApiKey("");
                setByokOpen(false);
              }}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              清空并使用默认
            </button>
            <button
              type="button"
              onClick={() => setByokOpen(false)}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              确认配置
            </button>
          </div>
        </div>
      </NativeModal>
    </main>
  );
}
