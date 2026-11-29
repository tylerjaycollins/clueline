import { after, NextResponse } from "next/server";
import { applyAction, GameError, viewFor } from "@/lib/game";
import { mutateRoom, touchSeen } from "@/lib/store";
import { errorResponse, findMe, normalizeCode, noStore } from "@/lib/server";
import type { Action, Player } from "@/lib/types";
import { familyResult, matchIdOf, reportFamilyResult, withdrawFamilyResult } from "@/lib/family";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const code = normalizeCode((await ctx.params).code);
    const body = (await req.json().catch(() => null)) as { pid?: string; s?: string; action?: Action } | null;
    if (!body?.action) throw new GameError("Missing action.");
    let me: Player | null = null;
    let before: { id?: string; over: boolean } | null = null;
    // Who is connected decides whether the room head's crown has passed on.
    const seenBefore = await touchSeen(code, null, Date.now());
    const room = await mutateRoom(code, (r) => {
      before = r.game ? { id: r.game.id, over: r.game.phase === "over" } : null;
      me = findMe(r, body.pid ?? null, body.s ?? null);
      if (!me) throw new GameError("You're not in this room anymore. Rejoin with the room code.", 403);
      applyAction(r, me, body.action!, Date.now(), Math.random, seenBefore);
    });
    const now = Date.now();
    // The family board: a game that just ended goes on it; undoing the winning move takes it back off.
    const was = before as { id?: string; over: boolean } | null;
    const g = room.game;
    if (g?.id && g.phase === "over" && !(was?.over && was.id === g.id)) {
      const result = familyResult(room);
      if (result?.players.length) after(() => reportFamilyResult(result, now));
    } else if (was?.over && was.id && g?.id === was.id && g.phase !== "over") {
      const matchId = matchIdOf(room.code, was.id);
      after(() => withdrawFamilyResult(matchId));
    }
    const seen = await touchSeen(code, (me as Player | null)?.id ?? null, now);
    return NextResponse.json({ view: viewFor(room, me, now, seen) }, noStore);
  } catch (err) {
    return errorResponse(err);
  }
}
