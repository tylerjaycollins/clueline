import { NextResponse } from "next/server";
import { addPlayer, cleanName, createRoom } from "@/lib/game";
import { claimRoom } from "@/lib/store";
import { errorResponse, newIds, noStore, randomCode } from "@/lib/server";

/** Create a room; the creator joins it right away. */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const name = cleanName(body.name);
    const now = Date.now();
    for (let attempt = 0; attempt < 20; attempt++) {
      const room = createRoom(randomCode(), now);
      const ids = newIds();
      addPlayer(room, name, { ...ids, now });
      if (await claimRoom(room)) {
        return NextResponse.json({ code: room.code, playerId: ids.id, secret: ids.secret }, noStore);
      }
    }
    return NextResponse.json({ error: "Couldn't find a free room code. Try again." }, { status: 503 });
  } catch (err) {
    return errorResponse(err);
  }
}
