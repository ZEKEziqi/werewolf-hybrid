import { NextResponse } from "next/server";
import { prisma } from "@/server/db";

export async function GET() {
  try {
    const matches = await prisma.match.findMany({
      where: { status: "FINISHED" },
      orderBy: { finishedAt: "desc" },
      take: 20,
      include: {
        seats: {
          orderBy: { seatNo: "asc" },
          select: {
            seatNo: true,
            nickname: true,
            isAI: true,
            role: true,
            aliveAtEnd: true,
          },
        },
      },
    });
    return NextResponse.json({ ok: true, matches });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "查询复盘列表失败" },
      { status: 500 }
    );
  }
}
