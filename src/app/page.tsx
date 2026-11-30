"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  Bot,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  FlaskConical,
  History,
  KeyRound,
  Moon,
  Server,
  Shield,
  Sparkles,
  Swords,
  User,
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
import {
  listLocalReplays,
  loadDemoLaunchConfig,
  saveDemoLaunchConfig,
} from "@/lib/localReplayStore";
import { NativeModal } from "@/components/NativeModal";
import { RulesModal } from "@/components/RulesModal";
import type { BYOKConfig } from "@/shared/types/game";

const IS_STATIC_DEMO = process.env.NEXT_PUBLIC_STATIC_DEMO === "true";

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

  // BYOK config
  const [byokOpen, setByokOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [byokBaseUrl, setByokBaseUrl] = useState("https://api.deepseek.com/v1");
  const [byokApiKey, setByokApiKey] = useState("");
  const [byokModel, setByokModel] = useState("deepseek-chat");

  const [replays, setReplays] = useState<ReplayListItem[]>([]);

  useEffect(() => {
    const saved = getSavedNickname();
    if (saved) setNickname(saved);

    if (IS_STATIC_DEMO) {
      const prevDemo = loadDemoLaunchConfig();
      if (prevDemo) {
        if (prevDemo.nickname) setNickname(prevDemo.nickname);
        setAnonymousMode(prevDemo.anonymousMode);
        if (prevDemo.byok) {
          setByokBaseUrl(prevDemo.byok.baseUrl);
          setByokApiKey(prevDemo.byok.apiKey);
          setByokModel(prevDemo.byok.model);
        }
      }
      setReplays(listLocalReplays());
      return;
    }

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

  const handleStartStaticDemo = () => {
    setError(null);
    const name = ensureName();
    saveDemoLaunchConfig({
      nickname: name,
      anonymousMode,
      byok: activeByok,
    });
    router.push("/play");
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
            {IS_STATIC_DEMO
              ? "GitHub Pages 在线单机试玩版 · 9人预女猎 · 1真人 + 8 AI"
              : "9人标准预女猎 · 屠边 · 狼队夜聊 · 双层心智 AI"}
          </div>
          <h1 className="bg-gradient-to-b from-amber-100 via-amber-200 to-amber-500 bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-5xl">
            暗夜圆桌 · 真人+AI 狼人杀
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
            {IS_STATIC_DEMO
              ? "纯前端浏览器运行版本：填入你自己的大模型 API Key（支持 DeepSeek / OpenRouter 等兼容 OpenAI 接口）即可直接与 8 位性格各异的 AI 展开传统狼人杀博弈，赛后解锁全员底牌与 AI 内心 OS。"
              : "1 人随时配 8 AI 秒开，或拉好友进房混排补位。开启「匿名模式」后连 F12 抓包也无法区分真假玩家，赛后解锁全员底牌、狼队密谋与每个 AI 的腹黑内心 OS。"}
          </p>
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-950/40 px-4 py-1.5 text-xs font-semibold text-amber-200 transition hover:border-amber-300 hover:bg-amber-900/50"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-400" />
              第一次玩？点此查看 9人预女猎 角色牌 & 每步流程指南
            </button>
          </div>
        </header>

        {/* Main Action Card */}
        <section className="rounded-2xl border border-slate-800/90 bg-[#101526]/90 p-5 shadow-2xl backdrop-blur sm:p-7">
          {IS_STATIC_DEMO ? (
            /* ==================== GITHUB PAGES STATIC DEMO LOBBY ==================== */
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div>
                  <label
                    htmlFor="nickname-input"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400"
                  >
                    你的玩家昵称
                  </label>
                  <input
                    id="nickname-input"
                    type="text"
                    maxLength={16}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="例如：月下推理家"
                    className="w-full rounded-xl border border-slate-700/80 bg-slate-950/70 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
                  />
                </div>

                {/* Inline BYOK Form */}
                <div className="space-y-3 rounded-xl border border-amber-500/30 bg-slate-950/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                      <KeyRound className="h-4 w-4 text-amber-400" />
                      填写你自己的大模型 API Key（浏览器直连，仅存当前标签页会话）
                    </span>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        API Base URL
                      </label>
                      <input
                        type="url"
                        value={byokBaseUrl}
                        onChange={(e) => setByokBaseUrl(e.target.value)}
                        placeholder="https://api.deepseek.com/v1"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-slate-400">
                        模型名称（Model）
                      </label>
                      <input
                        type="text"
                        value={byokModel}
                        onChange={(e) => setByokModel(e.target.value)}
                        placeholder="deepseek-chat"
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      API Key（推荐 DeepSeek / OpenRouter 等支持浏览器 CORS 的接口；留空也可先用内置规则引擎试玩流程）
                    </label>
                    <input
                      type="password"
                      value={byokApiKey}
                      onChange={(e) => setByokApiKey(e.target.value)}
                      placeholder="sk-..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-xs text-slate-200 transition hover:border-indigo-500/50">
                    <input
                      type="checkbox"
                      checked={anonymousMode}
                      onChange={(e) => setAnonymousMode(e.target.checked)}
                      className="h-4 w-4 rounded"
                    />
                    <EyeOff className="h-4 w-4 text-indigo-400" />
                    <span>匿名盲盒模式（隐藏 AI 人设与打字特征）</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleStartStaticDemo}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110"
                  >
                    <Zap className="h-4 w-4" />
                    {activeByok
                      ? "立即开始单人局（1真人 + 8 AI）"
                      : "免 Key 体验演示流程（内置规则引擎）"}
                  </button>
                </div>
              </div>

              {/* Right: Self-hosting notice for multiplayer */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 p-5 lg:col-span-5">
                <div className="space-y-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
                    <Server className="h-4 w-4 text-indigo-400" />
                    需要多人好友联机？请自行部署完整版
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-400">
                    GitHub Pages 为纯静态托管，仅提供<strong>单人 + 8 AI 浏览器直连试玩</strong>（复盘保存在本机浏览器）。如需以下完整联机功能，请前往仓库按照 README 一键部署 Node.js 完整版：
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    <li>• 6 位房间码邀请多位真人好友 + AI 自动补位</li>
                    <li>• 服务端安全托管默认 API Key（前端不暴露）</li>
                    <li>• 断线重连、AI 热托管与匿名防 F12 抓包隔离</li>
                    <li>• SQLite/PostgreSQL 数据库持久化与复盘链接分享</li>
                  </ul>
                  <a
                    href="https://github.com/ZEKEziqi/werewolf-hybrid"
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/50 bg-indigo-600/20 px-4 py-2 text-xs font-semibold text-indigo-100 transition hover:bg-indigo-600/35"
                  >
                    前往 GitHub 查看部署文档
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-4 text-center text-[11px] text-slate-400">
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <Shield className="mx-auto mb-1 h-4 w-4 text-sky-400" />
                    预·女·猎 + 3民
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <Bot className="mx-auto mb-1 h-4 w-4 text-purple-400" />
                    9 套不重名人设
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <Sparkles className="mx-auto mb-1 h-4 w-4 text-amber-400" />
                    内心 OS 复盘
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ==================== FULLSTACK MULTIPLAYER LOBBY ==================== */
            <div className="grid gap-6 lg:grid-cols-12">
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

              <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 p-5 lg:col-span-5">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                    <Swords className="h-4 w-4 text-amber-400" />
                    加入好友房间
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    输入房主分享的 6 位房间号，空位将由 9 套性格 AI 自动补齐。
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
                    9 套博弈人设
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2">
                    <Sparkles className="mx-auto mb-1 h-4 w-4 text-amber-400" />
                    内心 OS 复盘
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Newbie Quick-Start Guide Section */}
        <section className="rounded-2xl border border-slate-800/80 bg-[#0d111f]/85 p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-amber-100">
                <BookOpen className="h-4 w-4 text-amber-400" />
                新手 30 秒速览：9人预女猎规则与每步流程
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                好人阵营淘汰全部 3 狼获胜；狼人阵营杀光全部 3 神或全部 3 民（屠边）即胜。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-900/50"
            >
              查看完整细则与术语速查 →
            </button>
          </div>

          {/* 5 Role Cards at a glance */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-red-200">
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5 text-red-400" />
                  狼人
                </span>
                <span className="font-mono text-[10px]">×3</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                夜里密聊刀人；白天伪装好人或悍跳，发言期可随时<strong>自爆</strong>直接入夜。
              </p>
            </div>

            <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-sky-200">
                <span className="inline-flex items-center gap-1">
                  <Eye className="h-3.5 w-3.5 text-sky-400" />
                  预言家
                </span>
                <span className="font-mono text-[10px]">×1</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                每晚查验 1 人知晓好坏（金水/查杀），白天起跳报验带队出狼。
              </p>
            </div>

            <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-purple-200">
                <span className="inline-flex items-center gap-1">
                  <FlaskConical className="h-3.5 w-3.5 text-purple-400" />
                  女巫
                </span>
                <span className="font-mono text-[10px]">×1</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                解药、毒药各 1 瓶，同夜禁双药；仅首夜可自救，解药用完不再见刀口。
              </p>
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-amber-200">
                <span className="inline-flex items-center gap-1">
                  <Crosshair className="h-3.5 w-3.5 text-amber-400" />
                  猎人
                </span>
                <span className="font-mono text-[10px]">×1</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                被狼刀或放逐可翻牌开枪带走 1 人（被女巫毒死无法开枪）。
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-900/50 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5 text-slate-300" />
                  平民
                </span>
                <span className="font-mono text-[10px]">×3</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                无夜间技能，靠白天听发言、看票型辨真假预言家并投票出狼。
              </p>
            </div>
          </div>

          {/* 4-Step Loop */}
          <div className="mt-3 grid gap-2 border-t border-slate-800/80 pt-3 text-[11px] text-slate-300 sm:grid-cols-4">
            <div className="rounded-lg bg-slate-950/60 px-3 py-2">
              <strong className="text-indigo-300">① 黑夜行动</strong>：狼人密聊落刀，预言家查验，女巫决定救或毒。
            </div>
            <div className="rounded-lg bg-slate-950/60 px-3 py-2">
              <strong className="text-amber-300">② 天亮死讯</strong>：公布昨晚倒牌（不翻底牌）；仅首夜死者留遗言。
            </div>
            <div className="rounded-lg bg-slate-950/60 px-3 py-2">
              <strong className="text-sky-300">③ 麦序发言</strong>：按号位依次发言盘逻辑，狼人可随时自爆入夜。
            </div>
            <div className="rounded-lg bg-slate-950/60 px-3 py-2">
              <strong className="text-emerald-300">④ 投票放逐</strong>：全员暗投亮票，最高票出局，平票进 PK 重投。
            </div>
          </div>
        </section>

        {/* Recent Replays Section */}
        <section className="rounded-2xl border border-slate-800/80 bg-[#0d111f]/80 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <History className="h-4 w-4 text-purple-400" />
              {IS_STATIC_DEMO
                ? "本机近期完赛复盘（含狼聊与 AI 隐藏内心 OS）"
                : "近期完赛全景复盘（含狼聊与 AI 隐藏内心 OS）"}
            </h2>
            <span className="text-xs text-slate-500">共 {replays.length} 局记录</span>
          </div>

          {replays.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
              暂无已完结对局。点击上方开始你的第一局，完赛后即可在这里查看全员底牌与 AI 腹黑内心独白！
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {replays.map((m) => {
                const humanCount = m.seats.filter((s) => !s.isAI).length;
                const href = IS_STATIC_DEMO
                  ? `/local-replay?id=${m.id}`
                  : `/replay/${m.id}`;
                return (
                  <Link
                    key={m.id}
                    href={href}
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

      {/* Native <dialog> BYOK Configuration Modal (Fullstack mode) */}
      {!IS_STATIC_DEMO && (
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
      )}
      {/* Newbie Rules & Roles Guide Modal */}
      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </main>
  );
}
