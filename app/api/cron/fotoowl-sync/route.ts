import { NextRequest, NextResponse } from "next/server";
import { syncFotoowlEvents } from "@/lib/fotoowl-sync";
import { FotoOwlError } from "@/lib/fotoowl";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try { return NextResponse.json(await syncFotoowlEvents(), { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return NextResponse.json({ error: error instanceof FotoOwlError ? error.message : "FotoOwl event sync failed." }, { status: error instanceof FotoOwlError ? error.status : 500 }); }
}
