import { describe, expect, it } from "vitest";
import {
  createRoomState,
  fillEmptySeatsWithAI,
  getSeat,
  lockWolfKillAndEnterWitch,
  resolveNightAndStartDay,
  resolveVotes,
  startGame,
  submitHunterShot,
  submitSeerCheck,
  submitSpeech,
  submitVote,
  submitWitchAction,
  submitWolfChat,
  submitWolfKillVote,
  triggerSelfDestruct,
} from "../JudgeStateMachine";
import { projectGameState } from "../ViewProjector";
import type { AuthoritativeGameState, Role } from "@/shared/types/game";

function makeDeterministicGame(rolesBySeat: Role[], anonymousMode = false): AuthoritativeGameState {
  const state = createRoomState("123456", "host-1", "房主小明", { anonymousMode }, () => 0.1);
  fillEmptySeatsWithAI(state, "test-model", () => 0.2);
  startGame(state, "match-test-1", 1_000_000, () => 0.3);
  // Override roles deterministically for rule assertions
  for (let i = 0; i < 9; i++) {
    const s = state.seats[i];
    s.role = rolesBySeat[i];
    s.hunterCanShoot = rolesBySeat[i] === "HUNTER";
    s.witchAntidoteUsed = false;
    s.witchPoisonUsed = false;
    s.seerChecks = [];
  }
  return state;
}

const FIXED_ROLES: Role[] = [
  "WOLF",     // 1 (host human)
  "WOLF",     // 2
  "WOLF",     // 3
  "SEER",     // 4
  "WITCH",    // 5
  "HUNTER",   // 6
  "VILLAGER", // 7
  "VILLAGER", // 8
  "VILLAGER", // 9
];

describe("JudgeStateMachine & ViewProjector", () => {
  it("physically redacts AI metadata & inner thoughts in anonymous mode until GAME_OVER", () => {
    const state = makeDeterministicGame(FIXED_ROLES, true);
    // Add a wolf chat with innerThought
    submitWolfChat(state, 1, "今晚刀7号", "测试隐藏内心OS");

    // Seat 7 (not host, simulate viewer without role) -> let's test host Seat 1 (wolf) and an external viewer
    const wolfView = projectGameState(state, "host-1", false, false, null);
    expect(wolfView.seats[1].isAI).toBeUndefined();
    expect(wolfView.seats[1].personaId).toBeUndefined();
    expect(wolfView.seats[1].modelName).toBeUndefined();
    expect(wolfView.seats[0].displayName).toBe(state.seats[0].anonymousAlias);
    // Wolf sees wolf teammates' roles, NOT seat 4 seer's role
    expect(wolfView.seats[1].role).toBe("WOLF");
    expect(wolfView.seats[3].role).toBeUndefined();
    // Wolf sees wolf chat publicText, NEVER innerThought during active match
    const wc = wolfView.events.find((e) => e.type === "WOLF_CHAT");
    expect(wc?.publicText).toBe("今晚刀7号");
    expect(wc?.innerThought).toBeUndefined();

    // Non-wolf spectator (or villager) cannot see wolf chat at all
    const outsiderView = projectGameState(state, "non-existent", false, false, null);
    expect(outsiderView.events.find((e) => e.type === "WOLF_CHAT")).toBeUndefined();
  });

  it("enforces Witch rules: Day 1 self-save allowed, Day 2 self-save forbidden, no double potion, hides knife after antidote used", () => {
    const state = makeDeterministicGame(FIXED_ROLES, false);
    // Wolves knife Witch (seat 5) on Night 1
    submitWolfKillVote(state, 1, 5);
    submitWolfKillVote(state, 2, 5);
    submitSeerCheck(state, 4, 1);
    lockWolfKillAndEnterWitch(state);

    // Witch sees knife target 5 on Day 1 and can self-save
    const witchSeat = getSeat(state, 5);
    witchSeat.isAI = false;
    witchSeat.sessionId = "witch-session";
    const witchView1 = projectGameState(state, "witch-session", false, false, null);
    expect(witchView1.me.witchInfo?.tonightWolfTarget).toBe(5);
    expect(witchView1.me.witchInfo?.canSelfSaveTonight).toBe(true);

    submitWitchAction(state, 5, "SAVE");
    resolveNightAndStartDay(state);
    expect(getSeat(state, 5).alive).toBe(true); // saved!

    // Fast-forward Day 1 via wolf self-destruct to enter Night 2
    triggerSelfDestruct(state, 1, "自爆进夜");
    expect(state.day).toBe(2);
    expect(state.phase).toBe("NIGHT_WOLF");

    // Night 2: Wolves knife seat 7
    submitWolfKillVote(state, 2, 7);
    submitWolfKillVote(state, 3, 7);
    lockWolfKillAndEnterWitch(state);

    // Since antidote is already used, Witch MUST NOT see tonightWolfTarget!
    const witchView2 = projectGameState(state, "witch-session", false, false, null);
    expect(witchView2.me.witchInfo?.antidoteAvailable).toBe(false);
    expect(witchView2.me.witchInfo?.tonightWolfTarget).toBeNull();
    expect(() => submitWitchAction(state, 5, "SAVE")).toThrow();

    // Witch poisons Hunter (seat 6) -> Hunter cannot shoot!
    submitWitchAction(state, 5, "POISON", 6);
    resolveNightAndStartDay(state);
    expect(getSeat(state, 6).alive).toBe(false);
    expect(getSeat(state, 6).hunterCanShoot).toBe(false);
    expect(state.phase).toBe("DAY_SPEAKING"); // skipped HUNTER_NIGHT_SHOT!
  });

  it("allows Hunter killed by wolves to shoot, and triggers immediate win when last villager/god/wolf dies", () => {
    const state = makeDeterministicGame(FIXED_ROLES, false);
    // Night 1: Wolves knife Hunter (seat 6), Witch does nothing
    submitWolfKillVote(state, 1, 6);
    submitWolfKillVote(state, 2, 6);
    lockWolfKillAndEnterWitch(state);
    submitWitchAction(state, 5, "NONE");
    resolveNightAndStartDay(state);

    expect(state.phase).toBe("HUNTER_NIGHT_SHOT");
    expect(state.pendingHunterSeat).toBe(6);

    // Hunter shoots Wolf seat 2
    submitHunterShot(state, 6, 2);
    expect(getSeat(state, 2).alive).toBe(false);
    // Day 1 -> both Hunter (6) and shot victim (2) enter FIRST_NIGHT_LAST_WORDS
    expect(state.phase).toBe("FIRST_NIGHT_LAST_WORDS");
    expect(state.lastWordsQueue).toEqual([6, 2]);

    // Wolf seat 3 self-destructs during Day 1 last words -> swallows remaining last words!
    triggerSelfDestruct(state, 3, "吞遗言");
    expect(state.day).toBe(2);
    expect(state.phase).toBe("NIGHT_WOLF");

    // Night 2 -> enter Day 2 -> last wolf (seat 1) self-destructs -> GOOD wins immediately!
    lockWolfKillAndEnterWitch(state);
    submitWitchAction(state, 5, "NONE");
    resolveNightAndStartDay(state);
    triggerSelfDestruct(state, 1, "最后一只狼爆了");
    expect(state.phase).toBe("GAME_OVER");
    expect(state.winner).toBe("GOOD");
  });

  it("handles tied votes -> PK speaking -> second tie results in Peace Day", () => {
    const state = makeDeterministicGame(FIXED_ROLES, false);
    // Night 1 peace night (empty knife)
    lockWolfKillAndEnterWitch(state);
    submitWitchAction(state, 5, "NONE");
    resolveNightAndStartDay(state);
    expect(state.phase).toBe("DAY_SPEAKING");

    // All 9 speak and pass
    while (state.phase === "DAY_SPEAKING") {
      const speaker = state.speakingQueue[state.currentSpeakerIndex];
      submitSpeech(state, speaker, `${speaker}号过麦`, true);
    }
    expect(state.phase).toBe("VOTE_MAIN");

    // Create tie between seat 1 (2 votes) and seat 7 (2 votes)
    submitVote(state, 4, 1);
    submitVote(state, 5, 1);
    submitVote(state, 2, 7);
    submitVote(state, 3, 7);
    const r1 = resolveVotes(state);
    expect(r1.outcome).toBe("TIE_PK");
    expect(state.phase).toBe("PK_SPEAKING");
    expect(state.pkCandidates).toEqual([1, 7]);

    // PK speeches
    submitSpeech(state, 1, "我是好人", true);
    submitSpeech(state, 7, "我才是好人", true);
    expect(state.phase).toBe("VOTE_PK");
    // PK candidates (1 and 7) should not be in eligibleVoters
    expect(state.eligibleVoters).not.toContain(1);
    expect(state.eligibleVoters).not.toContain(7);

    // Second tie
    submitVote(state, 4, 1);
    submitVote(state, 2, 7);
    const r2 = resolveVotes(state);
    expect(r2.outcome).toBe("PEACE_DAY");
    expect(state.phase).toBe("NIGHT_WOLF");
    expect(state.day).toBe(2);
  });
});
