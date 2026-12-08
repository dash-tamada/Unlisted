import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { prismaErrorResponse } from "@/lib/prisma-error";
import { authorizeCampaignAction, CAPABILITIES } from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";
import {
  ELEMENT_TYPES,
  MARKER_KINDS,
  SHAPE_TYPES,
  validateLayout,
  type ElementType,
  type LayoutElement,
  type MarkerKind,
  type Point,
  type ShapeType,
} from "@/lib/layout-shapes";

/**
 * The event's venue layout — read and full-replace write.
 *
 * Gated on MANAGE_TICKET_PHASES, deliberately reusing the ticketing
 * capability rather than inventing a new one: the layout is a view onto the
 * ticket types, and anyone already trusted to create and price those is the
 * person who arranges them on a map. A separate permission would leave every
 * existing Event Partner locked out of their own venue map until someone
 * re-granted it.
 *
 * The write is a WHOLE-LAYOUT REPLACE rather than per-element CRUD. A layout
 * edit is inherently a batch — move three shapes, delete one, re-map another,
 * then press Save once — and replacing the set inside a transaction means the
 * saved map is always exactly what the admin saw, never a half-applied mix of
 * old and new elements from a partially-failed sequence of calls.
 */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const layout = await prisma.eventLayout.findUnique({
      where: { campaignId: params.id },
      include: { elements: { orderBy: { zIndex: "asc" } } },
    });

    // Ticket types are returned alongside the layout so the editor's mapping
    // dropdown and its live price labels come from one request — and, more
    // importantly, from the real ticketing tables rather than anything cached
    // on the layout itself.
    const ticketTypes = await prisma.ticketType.findMany({
      where: { campaignId: params.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        active: true,
        phases: { orderBy: { sequence: "asc" }, select: { price: true, status: true, sequence: true } },
      },
    });

    const gates = await prisma.gate.findMany({
      where: { campaignId: params.id, active: true },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, code: true },
    });

    return NextResponse.json({
      layout: layout
        ? {
            enabled: layout.enabled,
            canvasWidth: layout.canvasWidth,
            canvasHeight: layout.canvasHeight,
            gridEnabled: layout.gridEnabled,
            snapToGrid: layout.snapToGrid,
            gridSize: layout.gridSize,
            elements: layout.elements.map(serializeElement),
          }
        : null,
      ticketTypes: ticketTypes.map((t) => ({
        id: t.id,
        name: t.name,
        active: t.active,
        // The price a customer would pay right now: the active phase, or the
        // first upcoming one as a preview. Never stored on the element.
        price: currentPriceOf(t.phases),
      })),
      gates,
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not load the seating layout.");
  }
}

function currentPriceOf(phases: { price: number; status: string; sequence: number }[]): number | null {
  const active = phases.find((p) => p.status === "ACTIVE");
  if (active) return active.price;
  const upcoming = phases.find((p) => p.status === "UPCOMING");
  return upcoming ? upcoming.price : null;
}

function serializeElement(el: {
  id: string;
  elementType: string;
  shapeType: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  ticketTypeId: string | null;
  gateId: string | null;
  markerKind: string | null;
  points: unknown;
  displaySettings: unknown;
}) {
  return {
    id: el.id,
    elementType: el.elementType,
    shapeType: el.shapeType,
    name: el.name,
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
    rotation: el.rotation,
    zIndex: el.zIndex,
    ticketTypeId: el.ticketTypeId,
    gateId: el.gateId,
    markerKind: el.markerKind,
    points: (el.points as Point[] | null) ?? null,
    displaySettings: (el.displaySettings as Record<string, unknown> | null) ?? null,
  };
}

const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Parses one element off the wire. Every field is coerced and bounded here —
 *  this is a public-ish admin endpoint and the canvas is driven by pointer
 *  maths in the browser, so a NaN or an Infinity reaching the database would
 *  render an un-openable map that's hard to recover from. */
function parseElement(raw: unknown, index: number): { ok: true; value: LayoutElement } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: `Element ${index + 1} is malformed.` };
  const r = raw as Record<string, unknown>;

  const elementType = String(r.elementType) as ElementType;
  if (!ELEMENT_TYPES.includes(elementType)) return { ok: false, error: `Element ${index + 1} has an unknown type.` };

  const shapeType = String(r.shapeType) as ShapeType;
  if (!SHAPE_TYPES.includes(shapeType)) return { ok: false, error: `Element ${index + 1} has an unknown shape.` };

  const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 80) : "Untitled";

  const markerKindRaw = r.markerKind == null ? null : String(r.markerKind);
  const markerKind =
    markerKindRaw && (MARKER_KINDS as readonly string[]).includes(markerKindRaw) ? (markerKindRaw as MarkerKind) : null;

  let points: Point[] | null = null;
  if (Array.isArray(r.points)) {
    const parsed = r.points
      .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
      // Points are normalized 0..1 within the element's box; clamping here
      // means a dragged vertex can never escape its shape and produce a
      // polygon that renders outside its own bounds.
      .map((p) => ({ x: Math.min(1, Math.max(0, num(p.x))), y: Math.min(1, Math.max(0, num(p.y))) }))
      .slice(0, 60);
    if (parsed.length >= 3) points = parsed;
  }

  const ds = r.displaySettings && typeof r.displaySettings === "object" ? (r.displaySettings as Record<string, unknown>) : null;

  return {
    ok: true,
    value: {
      id: typeof r.id === "string" ? r.id : "",
      elementType,
      shapeType,
      name,
      x: num(r.x),
      y: num(r.y),
      // A zero-size shape is invisible and unselectable — effectively a lost
      // element the admin can't get back. Floor it at something grabbable.
      width: Math.max(8, num(r.width, 100)),
      height: Math.max(8, num(r.height, 100)),
      rotation: ((num(r.rotation) % 360) + 360) % 360,
      zIndex: Math.round(num(r.zIndex)),
      ticketTypeId: typeof r.ticketTypeId === "string" && r.ticketTypeId ? r.ticketTypeId : null,
      gateId: typeof r.gateId === "string" && r.gateId ? r.gateId : null,
      markerKind,
      points,
      displaySettings: ds
        ? {
            showName: ds.showName !== false,
            showPrice: ds.showPrice !== false,
            ...(typeof ds.fill === "string" ? { fill: ds.fill.slice(0, 32) } : {}),
            ...(typeof ds.textColor === "string" ? { textColor: ds.textColor.slice(0, 32) } : {}),
          }
        : null,
    },
  };
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await authorizeCampaignAction(req, params.id, CAPABILITIES.MANAGE_TICKET_PHASES);
  if ("error" in auth) return auth.error;

  try {
    const campaign = await prisma.campaign.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!campaign) return NextResponse.json({ error: "Event not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const enabled = body.enabled === true;

    const rawElements = Array.isArray(body.elements) ? body.elements : [];
    if (rawElements.length > 300) {
      return NextResponse.json({ error: "A layout can have at most 300 elements." }, { status: 400 });
    }

    const elements: LayoutElement[] = [];
    for (let i = 0; i < rawElements.length; i++) {
      const parsed = parseElement(rawElements[i], i);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
      elements.push(parsed.value);
    }

    // Only ticket types belonging to THIS event may be mapped. Without this,
    // a crafted request could point a zone at another event's ticket type and
    // sell the wrong ticket from the map.
    const ownTicketTypes = await prisma.ticketType.findMany({ where: { campaignId: params.id }, select: { id: true } });
    const ownTicketTypeIds = new Set(ownTicketTypes.map((t) => t.id));
    const ownGates = await prisma.gate.findMany({ where: { campaignId: params.id }, select: { id: true } });
    const ownGateIds = new Set(ownGates.map((g) => g.id));

    for (const el of elements) {
      if (el.ticketTypeId && !ownTicketTypeIds.has(el.ticketTypeId)) el.ticketTypeId = null;
      if (el.gateId && !ownGateIds.has(el.gateId)) el.gateId = null;
    }

    // Validation only bites when the layout is actually going live. A DISABLED
    // layout is a work in progress — blocking an admin from saving a
    // half-drawn map they intend to come back to would be hostile, and
    // nothing customer-facing reads it while it's off.
    if (enabled) {
      const issues = validateLayout(elements, Array.from(ownTicketTypeIds));
      if (issues.length > 0) {
        return NextResponse.json({ error: issues[0].message, issues }, { status: 400 });
      }
    }

    const canvasWidth = Math.min(6000, Math.max(400, Math.round(num(body.canvasWidth, 1200))));
    const canvasHeight = Math.min(6000, Math.max(300, Math.round(num(body.canvasHeight, 800))));
    const gridSize = Math.min(200, Math.max(4, Math.round(num(body.gridSize, 20))));

    const existing = await prisma.eventLayout.findUnique({ where: { campaignId: params.id }, select: { id: true, enabled: true } });

    // One transaction: the elements are swapped wholesale, so a reader can
    // never observe a layout that is half old and half new.
    const layout = await prisma.$transaction(async (tx) => {
      const saved = await tx.eventLayout.upsert({
        where: { campaignId: params.id },
        create: {
          campaignId: params.id,
          enabled,
          canvasWidth,
          canvasHeight,
          gridEnabled: body.gridEnabled !== false,
          snapToGrid: body.snapToGrid !== false,
          gridSize,
        },
        update: {
          enabled,
          canvasWidth,
          canvasHeight,
          gridEnabled: body.gridEnabled !== false,
          snapToGrid: body.snapToGrid !== false,
          gridSize,
        },
      });

      await tx.eventLayoutElement.deleteMany({ where: { layoutId: saved.id } });

      if (elements.length > 0) {
        await tx.eventLayoutElement.createMany({
          data: elements.map((el, i) => ({
            layoutId: saved.id,
            elementType: el.elementType,
            shapeType: el.shapeType,
            name: el.name,
            x: el.x,
            y: el.y,
            width: el.width,
            height: el.height,
            rotation: el.rotation,
            // Re-derived from array order rather than trusted from the client,
            // so z-index is always a clean 0..n-1 sequence with no gaps or
            // ties — ties would make paint order non-deterministic.
            zIndex: i,
            ticketTypeId: el.ticketTypeId,
            gateId: el.gateId,
            markerKind: el.markerKind,
            points: el.points ?? undefined,
            displaySettings: (el.displaySettings as object) ?? undefined,
          })),
        });
      }

      return saved;
    });

    await writeAuditLog({
      actor: auth.actor,
      action: existing ? "EVENT_LAYOUT_UPDATED" : "EVENT_LAYOUT_CREATED",
      entityType: "EventLayout",
      entityId: layout.id,
      campaignId: params.id,
      before: existing ? { enabled: existing.enabled } : null,
      after: { enabled, elementCount: elements.length },
    });

    const fresh = await prisma.eventLayout.findUnique({
      where: { id: layout.id },
      include: { elements: { orderBy: { zIndex: "asc" } } },
    });

    return NextResponse.json({
      layout: fresh && {
        enabled: fresh.enabled,
        canvasWidth: fresh.canvasWidth,
        canvasHeight: fresh.canvasHeight,
        gridEnabled: fresh.gridEnabled,
        snapToGrid: fresh.snapToGrid,
        gridSize: fresh.gridSize,
        elements: fresh.elements.map(serializeElement),
      },
    });
  } catch (err) {
    return prismaErrorResponse(err, "Could not save the seating layout.");
  }
}
