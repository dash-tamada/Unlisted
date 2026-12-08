import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdminSession } from "@/lib/require-admin";

const CONTENT_FIELDS = [
  "aboutContent",
  "contactContent",
  "privacyContent",
  "refundPolicyContent",
  "cancellationPolicyContent",
  "termsContent",
] as const;

export async function GET() {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const settings = await prisma.siteSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });

  return NextResponse.json({ settings });
}

export async function PATCH(req: NextRequest) {
  const session = await requirePlatformAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  for (const field of CONTENT_FIELDS) {
    const value = body[field];
    if (typeof value !== "string" && value !== null) continue;
    const trimmed = typeof value === "string" ? value.trim() : "";
    data[field] = trimmed || null;
  }

  const settings = await prisma.siteSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...data },
    update: data,
  });

  return NextResponse.json({ settings });
}
