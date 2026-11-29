import { NextResponse } from "next/server";
import { prisma } from "@/server/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const match = await prisma.match.findUnique({
      where: { id },
      include: {
        seats: { orderBy: { seatNo: "asc" } },
        events: { orderBy: { seq: "asc" } },
      },
    });
    if (!match) {
      return NextResponse.json({ ok: false, error: "未找到该对局复盘记录" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, match });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "读取复盘失败" },
      { status: 500 }
    );
  }
}
