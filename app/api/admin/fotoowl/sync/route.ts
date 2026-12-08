import { NextRequest, NextResponse } from "next/server";
import { resolveActor, broadcastOrganizationScope } from "@/lib/permissions";
import { FotoOwlError } from "@/lib/fotoowl";
import { syncFotoowlEvents } from "@/lib/fotoowl-sync";
import { hasSameRequestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const actor = await resolveActor(req);
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (broadcastOrganizationScope(actor).restricted) return NextResponse.json({ error: "Only a platform administrator can sync FotoOwl events." }, { status: 403 });
  if (!hasSameRequestOrigin(req)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  try { return NextResponse.json(await syncFotoowlEvents(), { headers: { "Cache-Control": "private, no-store" } }); }
  catch (error) { return NextResponse.json({ error: error instanceof FotoOwlError ? error.message : "Event sync could not finish. Your progress is saved; try again." }, { status: error instanceof FotoOwlError ? error.status : 500 }); }
}
