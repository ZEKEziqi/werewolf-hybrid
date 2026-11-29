import type {
  AuthoritativeGameState,
  DeathReason,
  ProjectedEvent,
  ProjectedGameState,
  ProjectedPrivateInfo,
  ProjectedSeat,
} from "@/shared/types/game";

const PUBLIC_DEATH_REASONS = new Set<DeathReason>([
  "EXILE",
  "SELF_DESTRUCT",
  "HUNTER_SHOT",
]);

export function getAliveHumanCount(state: AuthoritativeGameState): number {
  return state.seats.filter((s) => s.occupied && !s.isAI && s.alive).length;
}

export function canViewerUseGodView(state: AuthoritativeGameState): boolean {
  if (state.phase === "GAME_OVER") return true;
  if (state.phase === "LOBBY") return false;
  return getAliveHumanCount(state) === 0;
}

export function getCurrentSpeakerSeat(state: AuthoritativeGameState): number | null {
  if (
    state.phase === "DAY_SPEAKING" ||
    state.phase === "PK_SPEAKING"
  ) {
    return state.speakingQueue[state.currentSpeakerIndex] ?? null;
  }
  if (
    state.phase === "FIRST_NIGHT_LAST_WORDS" ||
    state.phase === "EXILE_LAST_WORDS"
  ) {
    return state.lastWordsQueue[state.currentLastWordsIndex] ?? null;
  }
  return null;
}

/**
 * STRICT PHYSICAL VIEW ISOLATION & ANONYMOUS REDACTION
 * Guarantees that no secret role, wolf chat, inner thought, or AI identity (in anonymous mode)
 * ever leaks into a client payload before authorized.
 */
export function projectGameState(
  state: AuthoritativeGameState,
  viewerSessionId: string | null,
  godViewRequested: boolean,
  hasCustomModel: boolean,
  customModelLabel: string | null,
  now = Date.now()
): ProjectedGameState {
  const isGameOver = state.phase === "GAME_OVER";
  const isLobby = state.phase === "LOBBY";
  const canToggleGodView = canViewerUseGodView(state);
  const godViewActive = isGameOver || (canToggleGodView && godViewRequested);

  // In anonymous mode during an active non-god-view game, completely strip all AI metadata
  const redactIdentity = state.config.anonymousMode && !isLobby && !godViewActive;

  const viewerSeat =
    viewerSessionId != null
      ? state.seats.find((s) => s.occupied && !s.isAI && s.sessionId === viewerSessionId) ?? null
      : null;

  const viewerRole = viewerSeat?.role ?? null;
  const isViewerWolf = viewerRole === "WOLF";
  const currentSpeakerSeat = getCurrentSpeakerSeat(state);

  const seats: ProjectedSeat[] = state.seats.map((s) => {
    const isMe = viewerSeat?.seatNo === s.seatNo;
    const isHost = s.sessionId != null && s.sessionId === state.hostSessionId;
    const canSeeRole =
      godViewActive ||
      isMe ||
      (isViewerWolf && s.role === "WOLF");

    const displayName = redactIdentity
      ? s.anonymousAlias
      : s.occupied
        ? s.nickname
        : `空位 ${s.seatNo}`;

    const projected: ProjectedSeat = {
      seatNo: s.seatNo,
      occupied: s.occupied,
      displayName,
      isMe,
      isHost,
      alive: s.alive,
      deathDay: s.deathDay,
      connected: s.isAI ? true : s.connected,
      hasVoted:
        (state.phase === "VOTE_MAIN" || state.phase === "VOTE_PK") &&
        Object.prototype.hasOwnProperty.call(state.voteBallots, s.seatNo),
      isSpeaking: currentSpeakerSeat === s.seatNo,
      isTyping: state.typingSeat === s.seatNo,
    };

    if (!redactIdentity) {
      projected.isAI = s.isAI;
      projected.aiTakeover = s.aiTakeover;
      projected.personaId = s.personaId;
      projected.personaName = s.personaName;
      projected.modelName = s.modelName;
    }

    if (canSeeRole) {
      projected.role = s.role;
    }

    if (
      s.deathReason != null &&
      (godViewActive || PUBLIC_DEATH_REASONS.has(s.deathReason))
    ) {
      projected.deathReason = s.deathReason;
    }

    return projected;
  });

  // Private role panel info
  const wolfTeammates =
    isViewerWolf || godViewActive
      ? state.seats.filter((s) => s.role === "WOLF").map((s) => s.seatNo)
      : [];

  let witchInfo: ProjectedPrivateInfo["witchInfo"] = null;
  if (viewerSeat && viewerRole === "WITCH") {
    const antidoteAvailable = !viewerSeat.witchAntidoteUsed;
    const poisonAvailable = !viewerSeat.witchPoisonUsed;
    // Traditional rule: Witch only sees tonight's knife target if she STILL has antidote!
    const tonightWolfTarget =
      state.phase === "NIGHT_WITCH" &&
      antidoteAvailable &&
      state.night?.wolfTargetLocked != null
        ? state.night.wolfTargetLocked
        : null;
    const canSelfSaveTonight =
      antidoteAvailable &&
      state.day === 1 &&
      tonightWolfTarget === viewerSeat.seatNo;

    witchInfo = {
      antidoteAvailable,
      poisonAvailable,
      canSelfSaveTonight,
      tonightWolfTarget,
    };
  }

  const wolfNightVotes =
    state.night && (isViewerWolf || godViewActive)
      ? { ...state.night.wolfVotes }
      : null;

  const myVoteTarget =
    viewerSeat &&
    (state.phase === "VOTE_MAIN" || state.phase === "VOTE_PK") &&
    Object.prototype.hasOwnProperty.call(state.voteBallots, viewerSeat.seatNo)
      ? state.voteBallots[viewerSeat.seatNo]
      : undefined;

  const me: ProjectedPrivateInfo = {
    mySeatNo: viewerSeat?.seatNo ?? null,
    myRole: viewerRole,
    wolfTeammates,
    seerChecks:
      viewerSeat && viewerRole === "SEER" ? [...viewerSeat.seerChecks] : [],
    witchInfo,
    hunterCanShoot:
      viewerSeat && viewerRole === "HUNTER" ? viewerSeat.hunterCanShoot : false,
    wolfNightVotes,
    myVoteTarget,
  };

  // Event filtering & innerThought redaction
  const events: ProjectedEvent[] = [];
  for (const ev of state.events) {
    let allowed = false;
    if (godViewActive) {
      allowed = true;
    } else if (ev.visibility === "PUBLIC") {
      allowed = true;
    } else if (ev.visibility === "WOLF" && isViewerWolf) {
      allowed = true;
    } else if (
      ev.visibility === "PRIVATE" &&
      viewerSeat &&
      ev.visibleToSeats?.includes(viewerSeat.seatNo)
    ) {
      allowed = true;
    }

    if (!allowed) continue;

    const projEv: ProjectedEvent = {
      seq: ev.seq,
      day: ev.day,
      phase: ev.phase,
      type: ev.type,
      actorSeat: ev.actorSeat,
      targetSeat: ev.targetSeat,
      visibility: ev.visibility,
      publicText: ev.publicText,
      meta: ev.meta,
      createdAt: ev.createdAt,
      audioUrl: ev.audioUrl,
    };

    if (godViewActive) {
      if (ev.innerThought) projEv.innerThought = ev.innerThought;
      if (ev.beliefUpdate) projEv.beliefUpdate = ev.beliefUpdate;
    }

    events.push(projEv);
  }

  return {
    matchId: state.matchId,
    roomCode: state.roomCode,
    phase: state.phase,
    day: state.day,
    config: { ...state.config },
    hasCustomModel,
    customModelLabel: redactIdentity ? null : customModelLabel,
    phaseDeadlineAt: state.phaseDeadlineAt,
    serverNow: now,
    seats,
    me,
    currentSpeakerSeat,
    speakingQueue: [...state.speakingQueue],
    pkCandidates: [...state.pkCandidates],
    eligibleVoters: [...state.eligibleVoters],
    pendingHunterSeat: state.pendingHunterSeat,
    ledger: state.ledger,
    events,
    winner: state.winner,
    winReason: state.winReason,
    canToggleGodView,
    godViewActive,
    speedMultiplier: state.speedMultiplier,
    typingSeat: state.typingSeat,
  };
}
