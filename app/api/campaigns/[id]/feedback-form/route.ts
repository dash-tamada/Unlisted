import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import {
  normalizeFeedbackFields,
  MAX_FEEDBACK_FIELDS,
  MAX_FIELD_LABEL_LENGTH,
  MAX_OPTION_LENGTH,
  MIN_CHOICE_OPTIONS,
} from "@/lib/event-feedback";

/** Loads this event's feedback form (builder config + response count). A
 *  campaign with no form yet is not an error — `form: null` just means the
 *  builder starts empty. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const form = await prisma.eventFeedbackForm.findUnique({
    where: { campaignId: params.id },
    include: { _count: { select: { responses: true } } },
  });

  if (!form) return NextResponse.json({ form: null });

  return NextResponse.json({
    form: {
      id: form.id,
      title: form.title,
      description: form.description,
      requireOtp: form.requireOtp,
      isOpen: form.isOpen,
      fields: normalizeFeedbackFields(form.fields),
      lastSentAt: form.lastSentAt,
      responseCount: form._count.responses,
    },
  });
}

/** Creates the form on first save (campaignId is @unique — one form per
 *  event, confirmed with the customer) or updates it on every save after.
 *  Deliberately an upsert: the builder always PUTs the whole config, there's
 *  no separate "create" step in the UI. Every field is re-validated here —
 *  the browser's own checks are a courtesy, this is the actual rule, same
 *  approach as the public submit route. */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_MESSAGING);
  if ("error" in auth) return auth.error;

  const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const title = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
  if (!title) return NextResponse.json({ error: "Give the form a title." }, { status: 400 });

  const rawFields = Array.isArray(body.fields) ? body.fields : [];
  if (rawFields.length === 0) {
    return NextResponse.json({ error: "Add at least one question before saving." }, { status: 400 });
  }
  if (rawFields.length > MAX_FEEDBACK_FIELDS) {
    return NextResponse.json({ error: `A form can have at most ${MAX_FEEDBACK_FIELDS} questions.` }, { status: 400 });
  }
  for (const f of rawFields) {
    const label = typeof f?.label === "string" ? f.label.trim() : "";
    if (!label) return NextResponse.json({ error: "Every question needs a label." }, { status: 400 });
    if (label.length > MAX_FIELD_LABEL_LENGTH) {
      return NextResponse.json({ error: `"${label.slice(0, 40)}…" is too long.` }, { status: 400 });
    }
    if (f.type === "SINGLE_CHOICE" || f.type === "MULTI_CHOICE") {
      const options = Array.isArray(f.options)
        ? f.options.filter((o: unknown) => typeof o === "string" && o.trim())
        : [];
      if (options.length < MIN_CHOICE_OPTIONS) {
        return NextResponse.json({ error: `"${label}" needs at least ${MIN_CHOICE_OPTIONS} options.` }, { status: 400 });
      }
      if (options.some((o: string) => o.length > MAX_OPTION_LENGTH)) {
        return NextResponse.json({ error: `An option under "${label}" is too long.` }, { status: 400 });
      }
    } else if (f.type !== "TEXT" && f.type !== "RATING") {
      return NextResponse.json({ error: "One of the questions has an invalid type." }, { status: 400 });
    }
  }

  const fields = normalizeFeedbackFields(rawFields);
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 1000) || null : null;
  const requireOtp = body.requireOtp === true;
  const isOpen = body.isOpen !== false;

  try {
    const form = await prisma.eventFeedbackForm.upsert({
      where: { campaignId: params.id },
      create: { campaignId: params.id, title, description, requireOtp, isOpen, fields },
      update: { title, description, requireOtp, isOpen, fields },
    });
    return NextResponse.json({ ok: true, form: { id: form.id } });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save the feedback form.");
  }
}
