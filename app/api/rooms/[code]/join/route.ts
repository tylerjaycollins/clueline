import { NextResponse } from "next/server";
import { addPlayer } from "@/lib/game";
import { mutateRoom } from "@/lib/store";
import { errorResponse, newIds, normalizeCode, noStore } from "@/lib/server";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const body = await req.json().catch(() => ({}));
    const ids = newIds();
    await mutateRoom(code, (room) => {
      addPlayer(room, body.name, { ...ids, screen: !!body.screen, now: Date.now() });
    });
    return NextResponse.json({ code, playerId: ids.id, secret: ids.secret }, noStore);
  } catch (err) {
    return errorResponse(err);
  }
}
