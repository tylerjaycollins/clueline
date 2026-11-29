import { NextResponse } from "next/server";
import { addPlayer } from "@/lib/game";
import { mutateRoom, touchSeen } from "@/lib/store";
import { errorResponse, newIds, normalizeCode, noStore } from "@/lib/server";
import type { Player } from "@/lib/types";
import { familyAccount } from "@/lib/family";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const body = await req.json().catch(() => ({}));
    const now = Date.now();
    const account = body.screen ? null : familyAccount(req);
    // Needed to tell a dropped player (take their seat back) from someone still playing.
    const seen = await touchSeen(code, null, now);
    let player: Player | null = null;
    await mutateRoom(code, (room) => {
      player = addPlayer(room, body.name, { ...newIds(), screen: !!body.screen, now, seen, accountId: account?.id });
    });
    const p = player as Player | null;
    if (!p) throw new Error("join failed");
    await touchSeen(code, p.id, now);
    return NextResponse.json({ code, playerId: p.id, secret: p.secret }, noStore);
  } catch (err) {
    return errorResponse(err);
  }
}
