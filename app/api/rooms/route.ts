import { NextResponse } from "next/server";
import { addPlayer, cleanName, createRoom, GameError } from "@/lib/game";
import { claimRoom } from "@/lib/store";
import { familyAccount } from "@/lib/family";
import { BLOCKED_CODE, errorResponse, newIds, noStore, randomCode } from "@/lib/server";

/** Create a room; the creator joins it right away. They may pick the 4 letters themselves. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const name = cleanName(body.name);
    const now = Date.now();
    const wanted = String(body.code ?? "").toUpperCase().replace(/[^A-Z]/g, "");
    if (wanted) {
      if (wanted.length !== 4) throw new GameError("Room codes are 4 letters. Leave it blank for a random one.");
      if (BLOCKED_CODE.test(wanted)) throw new GameError("That code isn't allowed. Try other letters.");
    }
    for (let attempt = 0; attempt < (wanted ? 1 : 20); attempt++) {
      const room = createRoom(wanted || randomCode(), now);
      const ids = newIds();
      addPlayer(room, name, { ...ids, now, accountId: familyAccount(req)?.id });
      if (await claimRoom(room)) {
        return NextResponse.json({ code: room.code, playerId: ids.id, secret: ids.secret }, noStore);
      }
    }
    if (wanted) throw new GameError(`Room ${wanted} is already open. Join it, or pick other letters.`, 409);
    return NextResponse.json({ error: "Couldn't find a free room code. Try again." }, { status: 503 });
  } catch (err) {
    return errorResponse(err);
  }
}
