import { NextResponse } from "next/server";
import { GameError, tick, viewFor } from "@/lib/game";
import { loadRoom, mutateRoom } from "@/lib/store";
import { errorResponse, findMe, normalizeCode, noStore } from "@/lib/server";

/**
 * Every screen polls this about once a second. Pass ?v=<version you have> and the
 * reply is just {same:true} until something changes, which keeps it cheap.
 */
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const q = new URL(req.url).searchParams;
    const now = Date.now();
    let room = await loadRoom(code);
    if (!room) throw new GameError("That room has closed or never existed.", 404);

    const g = room.game;
    if (g && g.phase !== "over" && g.turnEndsAt && now >= g.turnEndsAt) {
      room = await mutateRoom(code, (r) => void tick(r, Date.now()));
    }

    if (q.get("v") === String(room.version)) {
      return NextResponse.json({ same: true, serverNow: now }, noStore);
    }
    const me = findMe(room, q.get("pid"), q.get("s"));
    return NextResponse.json({ view: viewFor(room, me, now) }, noStore);
  } catch (err) {
    return errorResponse(err);
  }
}
