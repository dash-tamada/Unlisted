import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeActivityFormConfig, isRegistrationFormExpired } from "@/lib/activity-form";

// What the public form page renders from. Deliberately narrow: the field
// definitions and presentation only — never submissions, never the owning
// organization, never anything an admin can see.
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  const form = await prisma.registrationForm.findUnique({ where: { code: params.code.toUpperCase() } });
  if (!form) return NextResponse.json({ error: "Form not found" }, { status: 404 });

  const config = normalizeActivityFormConfig(form.config);

  return NextResponse.json({
    form: {
      name: form.name,
      code: form.code,
      expired: isRegistrationFormExpired(form.expiresAt),
      expiresAt: form.expiresAt,
      otpRequired: config.otpRequired,
      logo: config.logo,
      background: config.background,
      fields: config.fields,
      // The message is only revealed after a successful submit, so it isn't
      // sent here — see the submit route's response.
      hasConfirmation: config.confirmation.enabled,
    },
  });
}
