import { NextResponse } from "next/server";
import { GameError, viewFor } from "@/lib/game";
import { loadRoom, touchSeen } from "@/lib/store";
import { errorResponse, findMe, normalizeCode, noStore } from "@/lib/server";

/**
 * Every screen polls this about once a second. Pass ?v=<version you have> and the
 * reply is just {same:true} until something changes, which keeps it cheap.
 * Every 10 seconds a screen adds ?seen=1: that marks the player connected and always
 * returns the full view, so everyone's connected/offline marks stay fresh.
 */
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const q = new URL(req.url).searchParams;
    const now = Date.now();
    const room = await loadRoom(code);
    if (!room) throw new GameError("That room has closed or never existed.", 404);
    const me = findMe(room, q.get("pid"), q.get("s"));
    const checkIn = q.get("seen") === "1" && !!me;

    if (!checkIn && q.get("v") === String(room.version)) {
      return NextResponse.json({ same: true, serverNow: now }, noStore);
    }
    const seen = await touchSeen(code, checkIn ? me!.id : null, now);
    return NextResponse.json({ view: viewFor(room, me, now, seen) }, noStore);
  } catch (err) {
    return errorResponse(err);
  }
}
