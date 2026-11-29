import { z } from "zod";
import { getPersonaById } from "@/shared/personas";
import type { AuthoritativeGameState, BYOKConfig, SeatInternal } from "@/shared/types/game";
import { buildAgentContextPrompt, buildAgentSystemPrompt } from "./contextBuilder";
import { callStructuredLLM, resolveLLMConfig } from "./llmClient";

const SpeechOutputSchema = z.object({
  inner_thought: z.string().default(""),
  belief_update: z.record(z.string(), z.string()).optional().default({}),
  action: z.enum(["SPEAK", "SELF_DESTRUCT"]).optional().default("SPEAK"),
  public_speech: z.string().min(1),
});

const WolfChatOutputSchema = z.object({
  inner_thought: z.string().default(""),
  chat_message: z.string().min(1),
  suggested_kill: z.number().int().min(1).max(9).nullable().optional(),
});

const WolfKillSchema = z.object({
  inner_thought: z.string().default(""),
  target_seat: z.number().int().min(1).max(9).nullable(),
});

const SeerCheckSchema = z.object({
  inner_thought: z.string().default(""),
  target_seat: z.number().int().min(1).max(9),
});

const WitchActionSchema = z.object({
  inner_thought: z.string().default(""),
  action: z.enum(["NONE", "SAVE", "POISON"]),
  target_seat: z.number().int().min(1).max(9).nullable().optional(),
});

const VoteSchema = z.object({
  inner_thought: z.string().default(""),
  target_seat: z.number().int().min(1).max(9).nullable(),
});

const HunterShotSchema = z.object({
  inner_thought: z.string().default(""),
  target_seat: z.number().int().min(1).max(9).nullable(),
});

const UrgentSelfDestructSchema = z.object({
  inner_thought: z.string().default(""),
  should_self_destruct: z.boolean(),
  final_words: z.string().optional().default(""),
});

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export async function aiGenerateWolfChat(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  byok?: BYOKConfig | null
): Promise<{ innerThought: string; chatMessage: string; suggestedKill: number | null }> {
  const cfg = resolveLLMConfig(byok);
  const aliveNonWolves = state.seats
    .filter((s) => s.alive && s.role !== "WOLF")
    .map((s) => s.seatNo);
  const aliveAll = state.seats.filter((s) => s.alive).map((s) => s.seatNo);

  const sys = buildAgentSystemPrompt(state, seat);
  const ctx = buildAgentContextPrompt(state, seat);
  const user = `${ctx}

【当前任务：第 ${state.day} 夜狼人加密频道交流】
你正在夜间狼人秘密频道与队友快速沟通。必须像真人网杀夜聊一样极其简短直接（**严格控制在 8~28 字以内，一句话即可**）：
- ${
    state.day === 1
      ? "第1夜快速确认今晚刀谁、谁想明早悍跳（若队友已明确提出改刀某个号位或谁来跳，务必尊重并积极配合改口统一刀口，不要固执己见！）。"
      : "第2夜起直接报建议刀口（如“刀4预言家”或“行，听你的改刀3”），若有队友提出更优刀口请直接配合。"
  }
- 存活非狼号位：${aliveNonWolves.join("、")}（如需自刀也可提议狼队友）。

返回严格 JSON：
{
  "inner_thought": "简短内心分析",
  "chat_message": "8~28字极简狼队夜聊（绝不超过30字）",
  "suggested_kill": 某存活座位号数字或null
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    WolfChatOutputSchema,
    () => {
      const target = aliveNonWolves.length > 0 ? pickRandom(aliveNonWolves) : pickRandom(aliveAll);
      return {
        inner_thought: `第${state.day}夜优先压制外置位好人，建议刀${target}号。`,
        chat_message:
          state.day === 1
            ? `刀${target}号吧，谁想明早跳？`
            : `今晚刀${target}号。`,
        suggested_kill: target,
      };
    },
    { maxTokens: 1600, temperature: 0.75 }
  );

  let suggestedKill = res.suggested_kill ?? null;
  if (suggestedKill !== null && !aliveAll.includes(suggestedKill)) {
    suggestedKill = aliveNonWolves[0] ?? null;
  }

  return {
    innerThought: res.inner_thought,
    chatMessage: res.chat_message,
    suggestedKill,
  };
}

export async function aiDecideWolfKill(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  byok?: BYOKConfig | null
): Promise<{ innerThought: string; targetSeat: number | null }> {
  const cfg = resolveLLMConfig(byok);
  const aliveSeats = state.seats.filter((s) => s.alive).map((s) => s.seatNo);
  const aliveNonWolves = state.seats
    .filter((s) => s.alive && s.role !== "WOLF")
    .map((s) => s.seatNo);

  const sys = buildAgentSystemPrompt(state, seat);
  const ctx = buildAgentContextPrompt(state, seat);
  const user = `${ctx}

【当前任务：第 ${state.day} 夜狼人最终落刀确认】
请综合刚才狼队夜聊达成的最新共识（**特别注意：如果有队友刚在频道里明确提议改刀某号位，优先配合队友统一刀口**），从存活座位 [${aliveSeats.join("、")}] 中选择最终袭击目标（选 null 代表空刀）。
返回严格 JSON：
{
  "inner_thought": "简短理由",
  "target_seat": 存活座位号或null
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    WolfKillSchema,
    () => {
      // Align with teammates' existing votes if any
      const existing = Object.values(state.night?.wolfVotes ?? {}).filter(
        (v): v is number => v !== null && aliveSeats.includes(v)
      );
      const target =
        existing.length > 0
          ? existing[0]
          : aliveNonWolves.length > 0
            ? pickRandom(aliveNonWolves)
            : aliveSeats[0] ?? null;
      return {
        inner_thought: `配合狼队统一刀口，锁定${target}号。`,
        target_seat: target,
      };
    },
    { maxTokens: 400, temperature: 0.4, preferFast: true, timeoutMs: 12_000 }
  );

  let targetSeat = res.target_seat;
  if (targetSeat !== null && !aliveSeats.includes(targetSeat)) {
    targetSeat = aliveNonWolves[0] ?? aliveSeats[0] ?? null;
  }
  return { innerThought: res.inner_thought, targetSeat };
}

export async function aiDecideSeerCheck(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  byok?: BYOKConfig | null
): Promise<{ innerThought: string; targetSeat: number }> {
  const cfg = resolveLLMConfig(byok);
  const checkedSet = new Set(seat.seerChecks.map((c) => c.targetSeat));
  const candidates = state.seats
    .filter((s) => s.alive && s.seatNo !== seat.seatNo && !checkedSet.has(s.seatNo))
    .map((s) => s.seatNo);
  const fallbackCandidates = state.seats
    .filter((s) => s.alive && s.seatNo !== seat.seatNo)
    .map((s) => s.seatNo);
  const validTargets = candidates.length > 0 ? candidates : fallbackCandidates;

  const sys = buildAgentSystemPrompt(state, seat);
  const ctx = buildAgentContextPrompt(state, seat);
  const user = `${ctx}

【当前任务：第 ${state.day} 夜预言家查验】
请从尚未查验的存活玩家 [${validTargets.join("、")}] 中选择 1 位进行查验。
返回严格 JSON：
{
  "inner_thought": "为什么查验此人",
  "target_seat": 座位号数字
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    SeerCheckSchema,
    () => ({
      inner_thought: "优先查验焦点位或发言存疑的玩家。",
      target_seat: pickRandom(validTargets),
    }),
    { maxTokens: 400, temperature: 0.45, preferFast: true, timeoutMs: 12_000 }
  );

  const targetSeat = validTargets.includes(res.target_seat)
    ? res.target_seat
    : validTargets[0];
  return { innerThought: res.inner_thought, targetSeat };
}

export async function aiDecideWitchAction(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  byok?: BYOKConfig | null
): Promise<{ innerThought: string; action: "NONE" | "SAVE" | "POISON"; targetSeat?: number }> {
  const cfg = resolveLLMConfig(byok);
  const knifeTarget = !seat.witchAntidoteUsed ? state.night?.wolfTargetLocked ?? null : null;
  const canSave =
    !seat.witchAntidoteUsed &&
    knifeTarget !== null &&
    (state.day === 1 || knifeTarget !== seat.seatNo);
  const canPoison = !seat.witchPoisonUsed;
  const poisonCandidates = state.seats
    .filter((s) => s.alive && s.seatNo !== seat.seatNo)
    .map((s) => s.seatNo);

  const sys = buildAgentSystemPrompt(state, seat);
  const ctx = buildAgentContextPrompt(state, seat);

  const nightBrief = !seat.witchAntidoteUsed
    ? knifeTarget !== null
      ? `今晚被狼人袭击倒牌的是：${knifeTarget}号${knifeTarget === seat.seatNo ? "（正是你自己）" : ""}。`
      : "今晚平安夜，无人被狼人袭击。"
    : "你的解药已用完，无法得知今晚刀口。";

  const user = `${ctx}

【当前任务：第 ${state.day} 夜女巫用药决策】
${nightBrief}
当前可用选项：
- SAVE（使用解药救下 ${knifeTarget ?? "无"}号）：${canSave ? "可用" : "不可用"}
- POISON（使用毒药毒杀一位存活玩家，候选：${poisonCandidates.join("、")}）：${canPoison ? "可用（注意：首夜慎用盲毒）" : "不可用"}
- NONE（今晚不用药）：可用
规则提醒：同一晚不可双药；首夜一般推荐开解药救人保轮次。

返回严格 JSON：
{
  "inner_thought": "简短用药逻辑",
  "action": "NONE" | "SAVE" | "POISON",
  "target_seat": 仅当action为POISON时填座位号数字，否则填null
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    WitchActionSchema,
    () => {
      if (state.day === 1 && canSave) {
        return {
          inner_thought: "首夜开解药救下银水，帮好人稳住轮次。",
          action: "SAVE" as const,
          target_seat: null,
        };
      }
      return {
        inner_thought: "保留药水观察白天发言后再决定。",
        action: "NONE" as const,
        target_seat: null,
      };
    },
    { maxTokens: 500, temperature: 0.4, preferFast: true, timeoutMs: 12_000 }
  );

  if (res.action === "SAVE" && canSave) {
    return { innerThought: res.inner_thought, action: "SAVE" };
  }
  if (
    res.action === "POISON" &&
    canPoison &&
    res.target_seat != null &&
    poisonCandidates.includes(res.target_seat)
  ) {
    return {
      innerThought: res.inner_thought,
      action: "POISON",
      targetSeat: res.target_seat,
    };
  }
  return { innerThought: res.inner_thought, action: "NONE" };
}

interface SpeechBudget {
  label: string;
  rangeHint: string;
  guidance: string;
}

/**
 * Context-aware human-like speech length controller.
 * Prevents AI from writing 150-character essays when a real player would just say
 * 1-2 short sentences and pass the mic!
 */
function computeSpeechBudget(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  mode: "DAY_SPEAKING" | "PK_SPEAKING" | "FIRST_NIGHT_LAST_WORDS" | "EXILE_LAST_WORDS"
): SpeechBudget {
  const persona = getPersonaById(seat.personaId);
  const todaySpeeches = state.events.filter(
    (e) => e.day === state.day && e.visibility === "PUBLIC" && (e.type === "SPEECH" || e.type === "LAST_WORDS")
  );
  const mentionedMe = todaySpeeches.some(
    (e) =>
      e.actorSeat !== seat.seatNo &&
      new RegExp(`(^|\\D)${seat.seatNo}号?`).test(e.publicText)
  );
  const hasSeerReveal =
    seat.role === "SEER" && seat.seerChecks.length > 0;
  const hasWitchInfo =
    seat.role === "WITCH" && (seat.witchAntidoteUsed || seat.witchPoisonUsed);
  const wolfWantsJump =
    seat.role === "WOLF" &&
    state.day === 1 &&
    persona.aggression >= 0.8;

  if (mode === "PK_SPEAKING") {
    return {
      label: "PK 生死拉票",
      rangeHint: "45~100字",
      guidance: "你在 PK 台上随时可能被放逐，直接反击对手漏洞并拉票自证，言辞干脆有力。",
    };
  }

  if (mode === "FIRST_NIGHT_LAST_WORDS" || mode === "EXILE_LAST_WORDS") {
    if (seat.role === "SEER" || seat.role === "WITCH" || seat.role === "HUNTER") {
      return {
        label: "神职关键遗言",
        rangeHint: "35~85字",
        guidance: "你是神牌留遗言，简明交代你的查验/银水/用药或对狼坑的判断即可，别啰嗦。",
      };
    }
    return {
      label: "简短遗言",
      rangeHint: "12~40字",
      guidance: "你没有额外技能信息，真人此时只会简短表个身份、点一两个怀疑对象或吐槽一句直接过，严禁写长篇总结！",
    };
  }

  // DAY_SPEAKING:
  // 1. Spotlight roles / accused players / aggressive jumping wolf -> fuller speech
  if (hasSeerReveal || wolfWantsJump || mentionedMe) {
    const maxLen = persona.verbosity === "terse" ? "40~80字" : "55~115字";
    return {
      label: mentionedMe ? "被点名回应/焦点位" : "核心信息/起跳位",
      rangeHint: maxLen,
      guidance: mentionedMe
        ? "前面有人提到了你，重点回应质疑或反踩，同时表明你的站边，直奔主题。"
        : "你掌握核心查验或准备起跳带队，把关键信息与归票/今晚验人思路说清楚，不废话。",
    };
  }

  // 2. Day 1 early speaker with almost zero info -> ultra-short human pass!
  if (state.day === 1 && todaySpeeches.length <= 2) {
    return {
      label: "前置位零信息速过",
      rangeHint: "10~28字",
      guidance:
        "现在是第1天前置位，场上几乎零信息！真实玩家此时绝不会长篇大论，只会用1~2句大白话表个态度直接过麦（例如：“好人牌一张，前置位没信息，听后面起跳，过。”）。严格不要超过30字！",
    };
  }

  // 3. Witch with info or middle-order analytical player when info exists
  if (hasWitchInfo || (persona.verbosity === "expressive" && todaySpeeches.length >= 3)) {
    return {
      label: "局势分析/信息位",
      rangeHint: "35~75字",
      guidance: "只挑最核心的一两个疑点或立场发言，严禁复读前面大家已经说过的话。",
    };
  }

  // 4. Default regular seat / consensus follower -> short & crisp!
  const range = persona.verbosity === "terse" ? "12~32字" : "20~48字";
  return {
    label: "顺位简洁表态",
    rangeHint: range,
    guidance:
      "前面已经聊了不少，你不是焦点位也不是信息位。像真人一样简短表明站谁、踩谁或跟票即可，说完立刻“过”，严禁重复前人废话凑字数！",
  };
}

export async function aiGenerateDaySpeech(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  mode: "DAY_SPEAKING" | "PK_SPEAKING" | "FIRST_NIGHT_LAST_WORDS" | "EXILE_LAST_WORDS",
  byok?: BYOKConfig | null
): Promise<{
  innerThought: string;
  beliefUpdate: Record<string, string>;
  action: "SPEAK" | "SELF_DESTRUCT";
  publicSpeech: string;
}> {
  const cfg = resolveLLMConfig(byok);
  const sys = buildAgentSystemPrompt(state, seat);
  const ctx = buildAgentContextPrompt(state, seat);
  const budget = computeSpeechBudget(state, seat, mode);

  const canSelfDestruct =
    seat.role === "WOLF" &&
    seat.alive &&
    (mode === "DAY_SPEAKING" || mode === "PK_SPEAKING");

  const modeDesc: Record<typeof mode, string> = {
    DAY_SPEAKING: "第 " + state.day + " 天白天轮流发言阶段（轮到你上麦）",
    PK_SPEAKING: "平票 PK 台生死拉票发言阶段",
    FIRST_NIGHT_LAST_WORDS: "首夜倒牌遗言阶段",
    EXILE_LAST_WORDS: "被投票放逐后的最后遗言阶段",
  };

  const user = `${ctx}

【当前任务：${modeDesc[mode]}】
【本轮情境话量要求（务必严格遵守）：${budget.label} · 目标字数 ${budget.rangeHint}】
${budget.guidance}

请先在 inner_thought 里做真实私密推理（赛后复盘用，不限简短），更新 belief_update，再按上述字数要求输出自然口语公开发言 public_speech（绝不暴露底牌漏洞，绝不超字数写小作文）。
${
  canSelfDestruct
    ? '特殊说明：你是存活狼人，仅在彻底聊爆或神位全裸急需抢轮次时才把 action 设为 "SELF_DESTRUCT"，否则务必设为 "SPEAK"。'
    : 'action 必须设为 "SPEAK"。'
}

返回严格 JSON：
{
  "inner_thought": "你此刻最真实的私密心路历程与博弈算计",
  "belief_update": { "座位号字符串": "简短身份判断" },
  "action": "SPEAK",
  "public_speech": "严格符合 ${budget.rangeHint} 的自然口语公开发言（无Markdown，无括号动作）"
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    SpeechOutputSchema,
    () => {
      const aliveOthers = state.seats
        .filter((s) => s.alive && s.seatNo !== seat.seatNo)
        .map((s) => s.seatNo);
      const randomTarget = aliveOthers[0] ?? 1;
      if (seat.role === "SEER" && seat.seerChecks.length > 0) {
        const last = seat.seerChecks[seat.seerChecks.length - 1];
        return {
          inner_thought: `我是真预言家，把第${last.day}夜查验${last.targetSeat}号的结果报出来。`,
          belief_update: {
            [String(last.targetSeat)]: last.isWolf ? "铁查杀狼" : "金水好人",
          },
          action: "SPEAK" as const,
          public_speech: `拍身份，我是预言家，昨晚验了${last.targetSeat}号是${
            last.isWolf ? "查杀狼，全票出他" : "金水好人"
          }，过。`,
        };
      }
      if (seat.role === "WOLF") {
        const shortLines = [
          "好人一张，先听后面怎么聊，过。",
          "信息还不多，先跟大家节奏看票型，过。",
          "我好人位，这轮先重点听预言家和焦点位表水，过。",
        ];
        return {
          inner_thought: `低调潜伏，先观察后面走势。`,
          belief_update: { [String(randomTarget)]: "待观察" },
          action: "SPEAK" as const,
          public_speech: pickRandom(shortLines),
        };
      }
      const goodLines = [
        "好人牌，没啥额外信息，先听后面聊，过。",
        "我好人一张，这轮先看场上焦点位和票型，过。",
        "没什么好补充的，跟主线逻辑走，过。",
      ];
      return {
        inner_thought: `信息不多，简短过麦听后置位。`,
        belief_update: { [String(randomTarget)]: "待观察" },
        action: "SPEAK" as const,
        public_speech: pickRandom(goodLines),
      };
    },
    { maxTokens: 4096, temperature: 0.8 }
  );

  const finalAction: "SPEAK" | "SELF_DESTRUCT" =
    canSelfDestruct && res.action === "SELF_DESTRUCT" ? "SELF_DESTRUCT" : "SPEAK";

  return {
    innerThought: res.inner_thought,
    beliefUpdate: res.belief_update ?? {},
    action: finalAction,
    publicSpeech: res.public_speech.replace(/\*\*/g, "").trim(),
  };
}

export async function aiCheckUrgentWolfSelfDestruct(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  triggerSummary: string,
  byok?: BYOKConfig | null
): Promise<{ shouldSelfDestruct: boolean; innerThought: string; finalWords: string }> {
  const cfg = resolveLLMConfig(byok);
  if (cfg.source === "MOCK") {
    return { shouldSelfDestruct: false, innerThought: "", finalWords: "" };
  }

  const sys = buildAgentSystemPrompt(state, seat);
  const user = `【紧急局势快检】
刚刚场上发生关键事件：${triggerSummary}
你是存活狼人 ${seat.seatNo}号。只有在「极其有利」（例如：你刚被真预言家坐实查杀且场上已无翻盘空间、或者首夜遗言者即将公开双神位置需要你自爆吞掉剩余遗言抢黑夜刀口）时才选择自爆！90% 情况下应继续潜伏。

返回严格 JSON：
{
  "inner_thought": "简短权衡",
  "should_self_destruct": false,
  "final_words": "若自爆可留一句简短狠话，否则空字符串"
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    UrgentSelfDestructSchema,
    () => ({ should_self_destruct: false, inner_thought: "", final_words: "" }),
    { maxTokens: 300, temperature: 0.3, preferFast: true, timeoutMs: 8_000 }
  );

  return {
    shouldSelfDestruct: res.should_self_destruct,
    innerThought: res.inner_thought,
    finalWords: res.final_words ?? "",
  };
}

export async function aiDecideVote(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  byok?: BYOKConfig | null
): Promise<{ innerThought: string; targetSeat: number | null }> {
  const cfg = resolveLLMConfig(byok);
  const candidates = state.pkCandidates;
  const sys = buildAgentSystemPrompt(state, seat);
  const ctx = buildAgentContextPrompt(state, seat);

  const user = `${ctx}

【当前任务：第 ${state.day} 天${state.phase === "VOTE_PK" ? "PK 二次" : "主轮"}放逐投票】
候选可投号位：[${candidates.join("、")}]（也可填 null 弃票，但强烈建议明确投票推动局势）。
返回严格 JSON：
{
  "inner_thought": "简短投票理由",
  "target_seat": 候选座位号数字或null
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    VoteSchema,
    () => {
      // Speech-consistent fallback: honor any seat this AI just explicitly pushed in today's speech!
      const nonSelf = candidates.filter((n) => n !== seat.seatNo);
      const myTodaySpeech = [...state.events]
        .reverse()
        .find((e) => e.day === state.day && e.type === "SPEECH" && e.actorSeat === seat.seatNo);
      if (myTodaySpeech) {
        const match = myTodaySpeech.publicText.match(/(?:票|出|归票?|投|踩死|压)\s*([1-9])号?/);
        const mentioned = match ? Number(match[1]) : null;
        if (mentioned !== null && nonSelf.includes(mentioned)) {
          return {
            inner_thought: `与刚才白天发言保持一致，把票挂给 ${mentioned}号。`,
            target_seat: mentioned,
          };
        }
      }
      const nonWolf =
        seat.role === "WOLF"
          ? nonSelf.filter((n) => state.seats[n - 1]?.role !== "WOLF")
          : nonSelf;
      const pool = nonWolf.length > 0 ? nonWolf : nonSelf;
      const pick = pool.length > 0 ? pickRandom(pool) : null;
      return {
        inner_thought: `综合刚才发言逻辑，本轮把票挂给 ${pick ?? "弃票"}。`,
        target_seat: pick,
      };
    },
    { maxTokens: 450, temperature: 0.35, preferFast: true, timeoutMs: 12_000 }
  );

  let targetSeat = res.target_seat;
  if (targetSeat !== null && !candidates.includes(targetSeat)) {
    const fallback = candidates.find((n) => n !== seat.seatNo) ?? null;
    targetSeat = fallback;
  }
  return { innerThought: res.inner_thought, targetSeat };
}

export async function aiDecideHunterShot(
  state: AuthoritativeGameState,
  seat: SeatInternal,
  byok?: BYOKConfig | null
): Promise<{ innerThought: string; targetSeat: number | null }> {
  const cfg = resolveLLMConfig(byok);
  const aliveTargets = state.seats
    .filter((s) => s.alive && s.seatNo !== seat.seatNo)
    .map((s) => s.seatNo);
  const sys = buildAgentSystemPrompt(state, seat);
  const ctx = buildAgentContextPrompt(state, seat);

  const user = `${ctx}

【当前任务：猎人翻牌开枪】
你出局并触发了猎人技能！可开枪带走一名存活玩家 [${aliveTargets.join("、")}]，或者填 null 选择压枪不开（例如场上毫无信息怕误杀神民时）。
返回严格 JSON：
{
  "inner_thought": "简短开枪逻辑",
  "target_seat": 存活座位号数字或null
}`;

  const res = await callStructuredLLM(
    cfg,
    [
      { role: "system", content: sys },
      { role: "user", content: user },
    ],
    HunterShotSchema,
    () => ({
      inner_thought:
        state.day === 1
          ? "首夜倒牌全场无信息，先盲带一名可疑位或稳健压枪。"
          : "带走目前最像狼人的目标。",
      target_seat: state.day === 1 ? null : aliveTargets[0] ?? null,
    }),
    { maxTokens: 450, temperature: 0.4, preferFast: true, timeoutMs: 12_000 }
  );

  let targetSeat = res.target_seat;
  if (targetSeat !== null && !aliveTargets.includes(targetSeat)) {
    targetSeat = null;
  }
  return { innerThought: res.inner_thought, targetSeat };
}
