"use client";

import { useState } from "react";
import {
  BookOpen,
  Crosshair,
  Eye,
  Flame,
  FlaskConical,
  HelpCircle,
  Moon,
  Shield,
  Sun,
  Trophy,
  User,
  Vote,
} from "lucide-react";
import type { Role } from "@/shared/types/game";
import { NativeModal } from "./NativeModal";

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
  highlightRole?: Role | null;
}

interface RoleCardInfo {
  role: Role;
  name: string;
  count: string;
  faction: "好人阵营 · 神职" | "好人阵营 · 平民" | "狼人阵营";
  badgeCls: string;
  borderCls: string;
  ability: string;
  keyRule: string;
  newbieTip: string;
  icon: React.ReactNode;
}

const ROLE_CARDS: RoleCardInfo[] = [
  {
    role: "WOLF",
    name: "狼人",
    count: "×3 张",
    faction: "狼人阵营",
    badgeCls: "bg-red-600/30 text-red-200 border-red-500/50",
    borderCls: "border-red-500/35 bg-red-950/20",
    ability: "每晚睁眼在加密频道与狼队友商量战术，并统一投票袭击 1 名存活玩家（也可空刀）。",
    keyRule: "白天发言 / 遗言 / PK 阶段可随时点击「自爆」，立刻翻牌出局并打断白天跳过投票直接入夜。",
    newbieTip: "白天要假装好人，可以有人悍跳假预言家搅局，其余狼人深水潜伏或倒钩卖队友做高身份。",
    icon: <Flame className="h-4 w-4 text-red-400" />,
  },
  {
    role: "SEER",
    name: "预言家",
    count: "×1 张",
    faction: "好人阵营 · 神职",
    badgeCls: "bg-sky-500/25 text-sky-200 border-sky-400/50",
    borderCls: "border-sky-500/35 bg-sky-950/20",
    ability: "每晚查验 1 名存活玩家，立即获知对方属于【好人】还是【狼人】（不显示具体神民）。",
    keyRule: "夜间与狼人并行行动；本局无警徽，白天通常需要主动起跳报出查验结果（金水/查杀）带队。",
    newbieTip: "起跳时说清楚你验了谁、结果是什么、今晚准备验谁，帮好人建立信任并辨别假预言家。",
    icon: <Eye className="h-4 w-4 text-sky-400" />,
  },
  {
    role: "WITCH",
    name: "女巫",
    count: "×1 张",
    faction: "好人阵营 · 神职",
    badgeCls: "bg-purple-500/25 text-purple-200 border-purple-400/50",
    borderCls: "border-purple-500/35 bg-purple-950/20",
    ability: "拥有 1 瓶解药（救活当晚被狼袭击者）与 1 瓶毒药（毒杀 1 名存活玩家）。",
    keyRule: "同一晚不能双药齐用；仅第 1 夜可以自救，第 2 夜起不可自救；解药用完后后续夜晚将不再看到狼刀目标。",
    newbieTip: "首夜一般建议开解药救人保轮次；毒药尽量留到第 2~3 夜锁定铁狼再出手，慎防首夜盲毒好人。",
    icon: <FlaskConical className="h-4 w-4 text-purple-400" />,
  },
  {
    role: "HUNTER",
    name: "猎人",
    count: "×1 张",
    faction: "好人阵营 · 神职",
    badgeCls: "bg-amber-500/25 text-amber-200 border-amber-400/50",
    borderCls: "border-amber-500/35 bg-amber-950/20",
    ability: "当被狼人夜刀出局或白天被投票放逐时，可翻牌选择开枪带走场上 1 名存活玩家（也可压枪不开）。",
    keyRule: "如果被女巫用毒药毒杀，本局将无法发动开枪技能！",
    newbieTip: "前期先当普通好人藏好身份，避免被女巫误毒；一旦关键轮次被狼冲票，果断拍身份威慑全场。",
    icon: <Crosshair className="h-4 w-4 text-amber-400" />,
  },
  {
    role: "VILLAGER",
    name: "平民",
    count: "×3 张",
    faction: "好人阵营 · 平民",
    badgeCls: "bg-slate-600/40 text-slate-200 border-slate-500/50",
    borderCls: "border-slate-700/80 bg-slate-900/50",
    ability: "没有任何夜间技能，全程闭眼，依靠白天发言与投票推进局势。",
    keyRule: "平民全灭同样会导致狼人屠民获胜，因此每一张平民的存活与投票都至关重要。",
    newbieTip: "认真听真假预言家对跳、善用右侧「记牌器」标身份和看历史票型，表水诚恳别替狼抗推。",
    icon: <User className="h-4 w-4 text-slate-300" />,
  },
];

const FLOW_STEPS = [
  {
    step: "01",
    title: "黑夜降临 · 狼人密谋 & 预言家查验",
    icon: <Moon className="h-4 w-4 text-indigo-400" />,
    desc: "天黑后，3 名狼人在加密频道里快速商量谁明早悍跳、今晚刀谁，并点击按钮统一刀口；同时预言家选择 1 名存活玩家查验阵营。平民和猎人安心等待天亮即可。",
  },
  {
    step: "02",
    title: "深夜 · 女巫用药抉择",
    icon: <FlaskConical className="h-4 w-4 text-purple-400" />,
    desc: "狼人落刀锁定后进入女巫回合：若解药尚存，女巫会看到今晚被袭击的号位，决定是否开解药救人；若未开解药且有毒药，也可选择毒杀 1 人，或直接跳过不用药。",
  },
  {
    step: "03",
    title: "天亮报死讯 · 猎人开枪 & 首夜遗言",
    icon: <Sun className="h-4 w-4 text-amber-400" />,
    desc: "法官公布昨晚倒牌号位（平安夜则无人倒牌，死讯不公开底牌与死因）。若猎人夜死且非被毒，立即选择是否开枪。仅第 1 夜出局的玩家有遗言，第 2 夜起夜死无遗言。",
  },
  {
    step: "04",
    title: "白天严格麦序发言（狼人可随时自爆）",
    icon: <Shield className="h-4 w-4 text-sky-400" />,
    desc: "存活玩家按系统公布的座位顺序轮流上麦独立发言，其他人禁言倾听。轮到你时输入推理并点击「发送并过麦」。期间存活狼人可随时点击「自爆」强制中断白天直接入夜。",
  },
  {
    step: "05",
    title: "全员放逐投票 & 平票 PK 台",
    icon: <Vote className="h-4 w-4 text-emerald-400" />,
    desc: "全员发言完毕后同时暗投放逐目标（可弃票），投完统一亮票。唯一最高票者被放逐并留遗言（猎人被放逐可在遗言后开枪）；若多人并列最高票，平票者依次 PK 发言后由其余人重投，仍平票则平安日无人出局。",
  },
  {
    step: "06",
    title: "屠边判胜 & 解锁全景 AI 内心 OS 复盘",
    icon: <Trophy className="h-4 w-4 text-amber-400" />,
    desc: "重复黑夜与白天循环，直至达成屠狼或屠边条件。结算后立刻揭晓全员底牌、真人/AI 标签、狼队夜间密谋记录，以及每个 AI 发言时真正的「隐藏内心 OS」！",
  },
];

const GLOSSARY = [
  ["屠边", "狼人只要让全部 3 名神职出局（屠神）或全部 3 名平民出局（屠民）即获胜；好人需放逐全部 3 狼。"],
  ["金水 / 查杀", "预言家验出的好人叫「金水」，验出的狼人叫「查杀」。"],
  ["银水", "女巫夜间用解药救下的玩家（通常首夜救人被默认偏好，但要提防狼人自刀骗药）。"],
  ["悍跳", "狼人假冒预言家跳出来报假查验，与真预言家争夺好人信任。"],
  ["倒钩 / 深水", "狼人隐藏极深，甚至顺着真预言家一起踩狼队友来洗白自己，活到决赛圈偷轮次。"],
  ["抗推", "好人因为发言不好或被狼带节奏，代替狼人被投票放逐出局。"],
  ["过麦", "结束自己本轮发言，把麦序交给下一位玩家。"],
];

export function RulesModal({ open, onClose, highlightRole }: RulesModalProps) {
  const [tab, setTab] = useState<"ROLES" | "FLOW" | "WIN">("ROLES");

  // Put viewer's own role first when opened mid-game so newbies immediately see their card!
  const orderedRoles = highlightRole
    ? [
        ...ROLE_CARDS.filter((r) => r.role === highlightRole),
        ...ROLE_CARDS.filter((r) => r.role !== highlightRole),
      ]
    : ROLE_CARDS;

  return (
    <NativeModal
      open={open}
      onClose={onClose}
      wide
      title="📖 暗夜圆桌 · 9人预女猎新手规则与角色指南"
    >
      <div className="space-y-4 text-xs">
        {/* Quick 1-sentence TL;DR */}
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-3.5 py-2.5 leading-relaxed text-amber-100">
          <strong>一句话看懂玩法：</strong>9 名玩家分成 <strong>好人阵营（3神 + 3民）</strong> 与{" "}
          <strong>狼人阵营（3狼）</strong>。黑夜狼人暗中袭击、神职动用技能；白天大家轮流发言盘逻辑、投票放逐怀疑对象。好人找出全部 3 狼即胜，狼人杀光全部神或全部民（屠边）即胜！
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 p-1">
          {(
            [
              ["ROLES", "🃏 每个牌是干什么的", BookOpen],
              ["FLOW", "🔄 每个步骤做什么", Moon],
              ["WIN", "⚖️ 胜负细则与术语", HelpCircle],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                tab === key
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab 1: Roles */}
        {tab === "ROLES" && (
          <div className="space-y-2.5">
            {orderedRoles.map((card) => {
              const isMine = highlightRole === card.role;
              return (
                <div
                  key={card.role}
                  className={`rounded-xl border p-3.5 transition ${
                    isMine
                      ? "border-amber-400 bg-amber-950/30 ring-1 ring-amber-400/40"
                      : card.borderCls
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {card.icon}
                      <span className="text-sm font-bold text-slate-100">{card.name}</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${card.badgeCls}`}>
                        {card.count}
                      </span>
                      {isMine && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                          你的本局底牌
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">{card.faction}</span>
                  </div>

                  <div className="mt-2 space-y-1.5 leading-relaxed text-slate-200">
                    <p>
                      <strong className="text-slate-100">核心技能：</strong>
                      {card.ability}
                    </p>
                    <p className="text-slate-300">
                      <strong className="text-amber-200">关键细则：</strong>
                      {card.keyRule}
                    </p>
                    <p className="rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-slate-300">
                      💡 <strong>新手建议：</strong>
                      {card.newbieTip}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 2: Step-by-Step Flow */}
        {tab === "FLOW" && (
          <div className="space-y-2.5">
            {FLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="flex gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-800 font-mono text-xs font-extrabold text-amber-300">
                  {item.step}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-slate-100">
                    {item.icon}
                    <span>{item.title}</span>
                  </div>
                  <p className="leading-relaxed text-slate-300">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Win Rules & Newbie Glossary */}
        {tab === "WIN" && (
          <div className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 p-3.5">
                <h3 className="font-bold text-sky-200">🛡️ 好人阵营获胜条件</h3>
                <p className="mt-1.5 leading-relaxed text-slate-300">
                  通过白天放逐、女巫毒杀或猎人开枪，将场上全部 <strong>3 名狼人</strong> 淘汰出局。
                </p>
              </div>
              <div className="rounded-xl border border-red-500/35 bg-red-950/25 p-3.5">
                <h3 className="font-bold text-red-200">🐺 狼人阵营获胜条件（屠边）</h3>
                <p className="mt-1.5 leading-relaxed text-slate-300">
                  让全部 <strong>3 名神职（预/女/猎）</strong> 出局，<strong>或者</strong> 让全部{" "}
                  <strong>3 名平民</strong> 出局，达成其一即刻获胜！
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <h3 className="mb-2 font-bold text-amber-200">📌 特别规则提醒</h3>
              <ul className="space-y-1.5 leading-relaxed text-slate-300">
                <li>
                  • <strong>暗牌机制</strong>：夜死与白天放逐均不翻底牌，仅狼人自爆与猎人开枪暴露身份。
                </li>
                <li>
                  • <strong>遗言规则</strong>：仅「第 1 夜倒牌者」与「白天投票放逐者」有遗言；第 2 夜起夜死与狼人自爆均无遗言。
                </li>
                <li>
                  • <strong>防读秒机制</strong>：夜晚设有保底时长，避免通过“夜晚秒过”场外推断女巫是否阵亡或空药。
                </li>
                <li>
                  • <strong>右侧记牌器</strong>：对局中可随时给 1~9 号标上「预/女/猎/铁狼/金水/银水」角标，仅自己可见，助你理清逻辑。
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <h3 className="mb-2 font-bold text-purple-200">💬 常见狼人杀术语速查</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {GLOSSARY.map(([term, meaning]) => (
                  <div key={term} className="rounded-lg bg-slate-900/75 p-2.5">
                    <div className="font-bold text-amber-200">{term}</div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">{meaning}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </NativeModal>
  );
}
