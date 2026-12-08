import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { normalizeActivityFormConfig, isRegistrationFormExpired } from "@/lib/activity-form";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/validators";
import { rateLimitByIp } from "@/lib/rate-limit";

// 10MB rather than the 60MB admin media routes allow — this endpoint is
// unauthenticated by necessity (participants aren't logged in), so the cap
// is deliberately tight.
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

// Handles an IMAGE field on a public form. Only accepts an upload for a
// form that exists, isn't expired, and actually has an image field with the
// given id — so it can't be used as open blob storage.
export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const limited = await rateLimitByIp(req, "form-upload", 10, 60);
  if (limited) return limited;

  const form = await prisma.registrationForm.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });
  if (isRegistrationFormExpired(form.expiresAt)) {
    return NextResponse.json({ error: "This form is closed." }, { status: 410 });
  }

  const formData = await req.formData();
  const fieldId = formData.get("fieldId");
  const file = formData.get("file");

  const config = normalizeActivityFormConfig(form.config);
  const field = config.fields.find((f) => f.id === fieldId);
  if (!field || field.type !== "IMAGE") {
    return NextResponse.json({ error: "This form has no image field by that name." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    return NextResponse.json({ error: "Please upload a JPG or PNG image." }, { status: 400 });
  }
  if (file.size > MAX_SIZE_BYTES) {
    return NextResponse.json({ error: "Image must be under 10MB." }, { status: 400 });
  }

  // R2-05: file.type is a client-supplied header, not a guarantee of what's
  // actually in the body — check the real magic bytes so a spoofed
  // Content-Type can't smuggle arbitrary content onto a public bucket under
  // an image extension.
  const head = Buffer.from(await file.slice(0, 8).arrayBuffer());
  const isPng = head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isJpg = head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (!isPng && !isJpg) {
    return NextResponse.json({ error: "That file doesn't look like a valid JPG or PNG image." }, { status: 400 });
  }

  try {
    // Extension comes from the verified magic bytes, never the
    // client-supplied filename.
    const ext = isPng ? ".png" : ".jpg";
    const hash = crypto.randomBytes(8).toString("hex");
    const blob = await put(`form-uploads/${form.id}/${hash}${ext}`, file, {
      access: "public",
      addRandomSuffix: false,
    });
    return NextResponse.json({ url: blob.url });
  } catch (err) {
    console.error("Form image upload failed:", err);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
}
