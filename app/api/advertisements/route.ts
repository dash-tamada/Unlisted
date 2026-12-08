import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";
import { ADVERTISEMENT_PLACEMENTS } from "@/lib/validators";
import { prismaErrorResponse } from "@/lib/prisma-error";

export async function GET() {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const advertisements = await prisma.advertisement.findMany({ orderBy: { order: "asc" } });
  return NextResponse.json({ advertisements });
}

/** Creates a new ad. Expects JSON with imageUrl/mobileImageUrl already
 *  pointing at Vercel Blob — the admin page uploads the actual file bytes
 *  straight to Blob itself (see /api/advertisements/upload) before calling
 *  this route, so a banner's file size never has to pass through this
 *  Serverless Function's ~4.5MB request-body limit. */
export async function POST(req: NextRequest) {
  try {
    return await handlePost(req);
  } catch (err) {
    return prismaErrorResponse(err, "Could not save the advertisement.");
  }
}

async function handlePost(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const imageUrl = body.imageUrl;
  const mobileImageUrl = typeof body.mobileImageUrl === "string" && body.mobileImageUrl ? body.mobileImageUrl : null;
  const linkUrl = typeof body.linkUrl === "string" ? body.linkUrl : null;
  const title = typeof body.title === "string" ? body.title : null;
  const placementRaw = body.placement;
  const placement = ADVERTISEMENT_PLACEMENTS.includes(placementRaw as (typeof ADVERTISEMENT_PLACEMENTS)[number])
    ? (placementRaw as (typeof ADVERTISEMENT_PLACEMENTS)[number])
    : "TOP";

  if (typeof imageUrl !== "string" || !imageUrl) {
    return NextResponse.json({ error: "An image is required." }, { status: 400 });
  }
  if (linkUrl && linkUrl.trim()) {
    try {
      new URL(linkUrl.trim());
    } catch {
      return NextResponse.json({ error: "Enter a valid link URL, or leave it blank." }, { status: 400 });
    }
  }

  try {
    const maxOrder = await prisma.advertisement.aggregate({ where: { placement }, _max: { order: true } });
    const advertisement = await prisma.advertisement.create({
      data: {
        imageUrl,
        mobileImageUrl,
        linkUrl: typeof linkUrl === "string" && linkUrl.trim() ? linkUrl.trim() : null,
        title: typeof title === "string" && title.trim() ? title.trim() : null,
        placement,
        order: (maxOrder._max?.order ?? -1) + 1,
      },
    });
    return NextResponse.json({ advertisement }, { status: 201 });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save the advertisement.");
  }
}
