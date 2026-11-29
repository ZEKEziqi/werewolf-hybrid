import { prisma } from "@/server/db";
import type { AuthoritativeGameState } from "@/shared/types/game";

/**
 * Persists a finished match and its complete event-sourced timeline (including
 * hidden AI inner thoughts & wolf night chats) for permanent /replay/[id] viewing.
 * NEVER persists BYOK API keys.
 */
export async function persistFinishedMatch(
  state: AuthoritativeGameState
): Promise<string | null> {
  if (!state.matchId) return null;

  try {
    const match = await prisma.match.upsert({
      where: { id: state.matchId },
      create: {
        id: state.matchId,
        roomCode: state.roomCode,
        status: "FINISHED",
        anonymousMode: state.config.anonymousMode,
        winner: state.winner,
        winReason: state.winReason,
        totalDays: state.day,
        configJson: JSON.stringify(state.config),
        finishedAt: new Date(),
        seats: {
          create: state.seats.map((s) => ({
            seatNo: s.seatNo,
            nickname: s.nickname || `玩家${s.seatNo}`,
            anonymousAlias: s.anonymousAlias,
            isAI: s.isAI,
            personaId: s.personaId,
            personaName: s.personaName,
            modelName: s.modelName,
            role: s.role ?? "VILLAGER",
            aliveAtEnd: s.alive,
            deathDay: s.deathDay,
            deathReason: s.deathReason,
          })),
        },
        events: {
          create: state.events.map((e) => ({
            seq: e.seq,
            day: e.day,
            phase: e.phase,
            type: e.type,
            actorSeat: e.actorSeat,
            targetSeat: e.targetSeat,
            visibility: e.visibility,
            publicText: e.publicText,
            innerThought: e.innerThought ?? null,
            beliefJson: e.beliefUpdate ? JSON.stringify(e.beliefUpdate) : null,
            metaJson: e.meta ? JSON.stringify(e.meta) : null,
            createdAt: new Date(e.createdAt),
          })),
        },
      },
      update: {
        status: "FINISHED",
        winner: state.winner,
        winReason: state.winReason,
        totalDays: state.day,
        finishedAt: new Date(),
      },
    });
    return match.id;
  } catch (err) {
    console.error("[MatchPersistence] Failed to persist match:", err);
    return null;
  }
}
