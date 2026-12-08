"use client";

import { Fragment, useEffect, useState } from "react";
import { Ticket, Plus, Trash2, Pencil, ChevronDown, ChevronUp, Users2, DoorOpen, Download } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { SeatingLayoutPanel } from "@/components/admin/SeatingLayoutPanel";

type GroupPackage = {
  id: string;
  name: string;
  personCount: number;
  discountType: "FIXED_AMOUNT" | "PERCENTAGE" | "CUSTOM_PRICE";
  discountValue: number | null;
  finalPrice: number;
  maxPerOrder: number | null;
  active: boolean;
};

type Phase = {
  id: string;
  name: string;
  description: string | null;
  scheduledStartAt: string;
  scheduledEndAt: string;
  allocation: number;
  soldCount: number;
  remaining: number;
  price: number;
  maxPerOrder: number | null;
  status: "UPCOMING" | "ACTIVE" | "SOLD_OUT" | "COMPLETED" | "DISABLED";
  autoAdvanceEnabled: boolean;
  sequence: number;
  groupTicketsEnabled: boolean;
  groupPackages: GroupPackage[];
  // PAID orders only — see the ticket-types route. Absent (0) for a caller
  // without VIEW_ORDERS, in which case maySeeRevenue below is false and none
  // of it is rendered.
  paidRevenuePaise: number;
  paidTickets: number;
  paidOrders: number;
};

type GateOption = { id: string; name: string };

type TicketType = {
  id: string;
  name: string;
  description: string | null;
  showUpcomingPhasePricing: boolean;
  active: boolean;
  gates: GateOption[];
  phases: Phase[];
};

const STATUS_TONE: Record<Phase["status"], "live" | "draft" | "neutral" | "gold" | "danger"> = {
  UPCOMING: "draft",
  ACTIVE: "live",
  SOLD_OUT: "gold",
  COMPLETED: "neutral",
  DISABLED: "danger",
};

function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  // The value here just seeds a datetime-local input for editing — display
  // elsewhere in the admin already goes through formatDateIST/formatTimeIST;
  // this is only ever fed back into parseISTDateTimeLocal on save.
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

type TypeTotals = { id: string; name: string; sold: number; listed: number; pct: number; revenuePaise: number };

function rupees(paise: number): string {
  return (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Sold-vs-listed roll-up for the panel header.
 *
 * `listed` counts allocation from every phase EXCEPT disabled ones — a
 * disabled phase's tickets can't be bought, so including them would inflate
 * the denominator with inventory that is not actually on sale. `sold` counts
 * every phase including disabled ones, because tickets sold before a phase
 * was switched off are still real tickets that real people hold.
 *
 * The number matches the per-phase SOLD column, which is committed
 * inventory: paid tickets plus checkouts still inside their hold window.
 * Holds that expire unpaid drop back out of it.
 */
function summarize(types: TicketType[]): {
  sold: number;
  listed: number;
  pct: number;
  revenuePaise: number;
  perType: TypeTotals[];
} {
  const perType = types.map((type) => {
    const sold = type.phases.reduce((n, p) => n + p.soldCount, 0);
    const listed = type.phases.reduce((n, p) => (p.status === "DISABLED" ? n : n + p.allocation), 0);
    const revenuePaise = type.phases.reduce((n, p) => n + (p.paidRevenuePaise || 0), 0);
    return {
      id: type.id,
      name: type.name,
      sold,
      listed,
      revenuePaise,
      pct: listed > 0 ? Math.min(100, (sold / listed) * 100) : 0,
    };
  });
  const sold = perType.reduce((n, t) => n + t.sold, 0);
  const listed = perType.reduce((n, t) => n + t.listed, 0);
  const revenuePaise = perType.reduce((n, t) => n + t.revenuePaise, 0);
  return { sold, listed, revenuePaise, pct: listed > 0 ? Math.min(100, (sold / listed) * 100) : 0, perType };
}

export function TicketPhasesPanel({ campaignId }: { campaignId: string }) {
  const [types, setTypes] = useState<TicketType[] | null>(null);
  // Server-decided: revenue is gated on VIEW_ORDERS, separately from the
  // MANAGE_TICKET_PHASES grant that opens this tab. Never inferred from the
  // numbers coming back — a genuinely zero-revenue event and a caller who
  // isn't allowed to see revenue would look identical.
  const [maySeeRevenue, setMaySeeRevenue] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newTypeName, setNewTypeName] = useState("");
  const [creatingType, setCreatingType] = useState(false);
  const [expandedPhase, setExpandedPhase] = useState<string | null>(null);
  const [phaseFormFor, setPhaseFormFor] = useState<string | null>(null);
  const [pendingDeleteType, setPendingDeleteType] = useState<string | null>(null);
  const [layoutConflict, setLayoutConflict] = useState<{ zoneCount: number; zoneNames: string[] } | null>(null);
  // Bumped after a ticket type is created or deleted so the seating layout
  // panel refetches — its mapping dropdown and live prices come from the
  // ticket system, so it must not keep showing a type that no longer exists.
  const [layoutRefreshKey, setLayoutRefreshKey] = useState(0);
  const [pendingDeletePhase, setPendingDeletePhase] = useState<{ typeId: string; phaseId: string } | null>(null);
  const [editingPhase, setEditingPhase] = useState<{ typeId: string; phase: Phase } | null>(null);

  // Which gate(s) this campaign has (from the Gates tab) — fetched once so
  // the "Link to Gate" editor below can offer a checklist instead of asking
  // an admin to type gate names/IDs by hand.
  const [gates, setGates] = useState<GateOption[] | null>(null);
  const [gateEditFor, setGateEditFor] = useState<TicketType | null>(null);
  const [gateEditSelection, setGateEditSelection] = useState<string[]>([]);
  const [savingGates, setSavingGates] = useState(false);

  async function load() {
    const res = await fetch(`/api/campaigns/${campaignId}/ticket-types`);
    const data = await res.json().catch(() => null);
    setTypes(data?.ticketTypes || []);
    setMaySeeRevenue(!!data?.maySeeRevenue);
  }

  async function loadGates() {
    const res = await fetch(`/api/campaigns/${campaignId}/gates`);
    const data = await res.json().catch(() => null);
    setGates((data?.gates || []).map((g: { id: string; name: string }) => ({ id: g.id, name: g.name })));
  }

  useEffect(() => {
    load();
    loadGates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  function openGateEditor(type: TicketType) {
    setGateEditFor(type);
    setGateEditSelection(type.gates.map((g) => g.id));
  }

  function toggleGateSelection(id: string) {
    setGateEditSelection((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  /** Sends the FULL desired gate set for this ticket type — this is what
   *  finalizePaidOrder (lib/tickets.ts) later reads to decide which gate a
   *  purchased ticket is issued against, and what the check-in route
   *  enforces for Gate Staff scanning at a specific gate. Leaving the
   *  selection empty means "no gate restriction" — any check-in staff with
   *  campaign access can scan it, same as before gates existed. */
  async function saveGateSelection() {
    if (!gateEditFor) return;
    setSavingGates(true);
    try {
      await fetch(`/api/campaigns/${campaignId}/ticket-types/${gateEditFor.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gateIds: gateEditSelection }),
      });
      setGateEditFor(null);
      await load();
    } finally {
      setSavingGates(false);
    }
  }

  async function createType(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newTypeName.trim().length < 1) return setError("Enter a ticket type name.");
    setCreatingType(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/ticket-types`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTypeName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "Could not create ticket type.");
      setNewTypeName("");
      await load();
    } finally {
      setCreatingType(false);
    }
  }

  async function toggleTypeActive(type: TicketType, next: boolean) {
    await fetch(`/api/campaigns/${campaignId}/ticket-types/${type.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: next }),
    });
    await load();
  }

  async function toggleUpcomingPricing(type: TicketType, next: boolean) {
    await fetch(`/api/campaigns/${campaignId}/ticket-types/${type.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showUpcomingPhasePricing: next }),
    });
    await load();
  }

  /** Deleting a ticket type that's drawn on the seating layout is a two-step
   *  confirmation. The first request comes back 409 with the mapped zone
   *  names; the admin then chooses to unmap and continue, which re-sends with
   *  `unmapLayoutZones=1`. The zones survive as unmapped shapes rather than
   *  being deleted — losing the drawing would be a much bigger surprise than
   *  losing the mapping. */
  async function confirmDeleteType(unmapLayoutZones = false) {
    if (!pendingDeleteType) return;
    const qs = unmapLayoutZones ? "?unmapLayoutZones=1" : "";
    const res = await fetch(`/api/campaigns/${campaignId}/ticket-types/${pendingDeleteType}${qs}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      if (data.layoutConflict) {
        setLayoutConflict(data.layoutConflict);
        return;
      }
      setPendingDeleteType(null);
      return setError(data.error || "Could not delete ticket type.");
    }

    setPendingDeleteType(null);
    setLayoutConflict(null);
    await load();
    setLayoutRefreshKey((k) => k + 1);
  }

  async function togglePhaseAuto(typeId: string, phase: Phase, next: boolean) {
    await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases/${phase.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ autoAdvanceEnabled: next }),
    });
    await load();
  }

  async function togglePhaseGroups(typeId: string, phase: Phase, next: boolean) {
    await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases/${phase.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groupTicketsEnabled: next }),
    });
    await load();
  }

  async function togglePhaseDisabled(typeId: string, phase: Phase) {
    const nextStatus = phase.status === "DISABLED" ? "UPCOMING" : "DISABLED";
    await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases/${phase.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    await load();
  }

  async function confirmDeletePhase() {
    if (!pendingDeletePhase) return;
    const { typeId, phaseId } = pendingDeletePhase;
    const res = await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases/${phaseId}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    setPendingDeletePhase(null);
    if (!res.ok) return setError(data.error || "Could not delete phase.");
    await load();
  }

  const totals = types && types.length > 0 ? summarize(types) : null;

  return (
    <div className="space-y-4">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <Ticket className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="font-display text-base font-semibold text-ink-900">Ticket Types &amp; Phases</h3>
            <p className="text-xs text-ink-500">Configure pricing tiers, sale windows, and group packages. Native to this platform — separate from any external embed code.</p>
          </div>
        </div>

        {totals && (
          <div className="mt-4 rounded-lg border border-mist-200 bg-mist-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-ink-500">Tickets sold</p>
                  <p className="mt-0.5 font-display text-2xl font-semibold leading-none text-ink-900">
                    {totals.sold.toLocaleString("en-IN")}
                    <span className="text-base font-medium text-ink-500"> / {totals.listed.toLocaleString("en-IN")}</span>
                  </p>
                  <p className="mt-1 text-xs text-ink-500">
                    {totals.listed > 0
                      ? `${totals.pct.toFixed(totals.pct % 1 === 0 ? 0 : 1)}% sold · ${Math.max(0, totals.listed - totals.sold).toLocaleString("en-IN")} left`
                      : "No allocation set yet"}
                  </p>
                </div>
                {maySeeRevenue && (
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink-500">Total sale</p>
                    <p className="mt-0.5 font-display text-2xl font-semibold leading-none text-ink-900">
                      ₹{rupees(totals.revenuePaise)}
                    </p>
                    <p className="mt-1 text-xs text-ink-500">Paid orders only</p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <a href={`/api/campaigns/${campaignId}/ticket-types/export?format=xlsx`}>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" /> Excel
                  </Button>
                </a>
                <a href={`/api/campaigns/${campaignId}/ticket-types/export?format=csv`}>
                  <Button variant="secondary" size="sm">
                    <Download className="h-3.5 w-3.5" /> CSV
                  </Button>
                </a>
              </div>
            </div>

            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-mist-200">
              <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${totals.pct}%` }} />
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {totals.perType.map((t) => (
                <div key={t.id} className="rounded-lg border border-mist-200 bg-white px-3 py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-medium text-ink-900">{t.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-ink-700">
                      <span className="font-semibold">{t.sold.toLocaleString("en-IN")}</span>
                      <span className="text-ink-500"> / {t.listed.toLocaleString("en-IN")}</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-mist-100">
                    <div className="h-full rounded-full bg-brand-400 transition-[width] duration-500" style={{ width: `${t.pct}%` }} />
                  </div>
                  {maySeeRevenue && (
                    <p className="mt-1.5 text-[11px] text-ink-500">₹{rupees(t.revenuePaise)} collected</p>
                  )}
                </div>
              ))}
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
              Counts committed inventory across every phase — paid tickets plus checkouts still inside their hold
              window — against the allocation currently on sale. Disabled phases are left out of the total on sale.
              {maySeeRevenue
                ? " Total sale counts paid orders only, so it can sit behind the ticket count while checkouts are still open."
                : ""}{" "}
              The download breaks all of this down phase by phase.
            </p>
          </div>
        )}

        <form onSubmit={createType} className="mt-4 flex items-end gap-3">
          <div className="flex-1">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">New ticket type</label>
            <Input value={newTypeName} onChange={(e) => setNewTypeName(e.target.value)} placeholder="e.g. General, VIP" />
          </div>
          <Button type="submit" loading={creatingType}>
            <Plus className="h-4 w-4" /> Add Ticket Type
          </Button>
        </form>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>

      {types === null ? (
        <p className="py-8 text-center text-sm text-ink-500">Loading…</p>
      ) : types.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-500">No ticket types yet — add one above.</p>
      ) : (
        types.map((type) => (
          <div key={type.id} className="rounded-xl2 border border-mist-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-display text-sm font-semibold text-ink-900">{type.name}</h4>
                {type.description && <p className="text-xs text-ink-500">{type.description}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-xs font-medium text-ink-600">
                  Show upcoming price <Toggle checked={type.showUpcomingPhasePricing} onChange={(n) => toggleUpcomingPricing(type, n)} />
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-ink-600">
                  Active <Toggle checked={type.active} onChange={(n) => toggleTypeActive(type, n)} />
                </label>
                <button
                  onClick={() => setPendingDeleteType(type.id)}
                  title="Delete ticket type"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Which gate(s) this type's holders may enter through — a
                ticket type with no gate picked stays scannable by any Gate
                Staff assigned to this event (no restriction), same as
                before gates existed. Assign staff to a gate from the Users
                page's "Gate Staff" role; this is the other half — which
                ticket types that gate actually accepts. */}
            <button
              onClick={() => openGateEditor(type)}
              className="mt-3 flex flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-mist-300 px-3 py-2 text-xs font-medium text-ink-600 hover:border-brand-300 hover:text-brand-600"
            >
              <DoorOpen className="h-3.5 w-3.5 shrink-0" />
              {type.gates.length === 0 ? (
                "No gate restriction — click to assign gate(s)"
              ) : (
                <>
                  Gates:{" "}
                  {type.gates.map((g) => (
                    <span key={g.id} className="rounded-full bg-mist-100 px-2 py-0.5 text-ink-700">
                      {g.name}
                    </span>
                  ))}
                </>
              )}
            </button>

            <div className="mt-4 overflow-x-auto rounded-lg border border-mist-100">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-mist-200 bg-mist-50 text-xs uppercase tracking-wide text-ink-500">
                    <th className="py-2.5 pl-3 pr-2 font-medium">Phase</th>
                    <th className="px-2 py-2.5 font-medium">Window</th>
                    <th className="px-2 py-2.5 font-medium">Price</th>
                    <th className="px-2 py-2.5 font-medium">Sold / Allocation</th>
                    <th className="px-2 py-2.5 font-medium">Status</th>
                    <th className="px-2 py-2.5 font-medium">Auto-advance</th>
                    <th className="px-2 py-2.5 font-medium">Groups</th>
                    <th className="py-2.5 pl-2 pr-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {type.phases.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-ink-500">
                        No phases yet.
                      </td>
                    </tr>
                  ) : (
                    type.phases.map((phase) => (
                      <Fragment key={phase.id}>
                        <tr className="border-b border-mist-100 last:border-0">
                          <td className="py-2.5 pl-3 pr-2 font-medium text-ink-900">{phase.name}</td>
                          <td className="px-2 py-2.5 text-xs text-ink-600">
                            {new Date(phase.scheduledStartAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                            {" – "}
                            {new Date(phase.scheduledEndAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                          </td>
                          <td className="px-2 py-2.5 text-ink-700">₹{phase.price}</td>
                          <td className="px-2 py-2.5 text-ink-700">
                            {phase.soldCount} / {phase.allocation}
                          </td>
                          <td className="px-2 py-2.5">
                            <Badge tone={STATUS_TONE[phase.status]}>{phase.status.replace("_", " ")}</Badge>
                          </td>
                          <td className="px-2 py-2.5">
                            <Toggle checked={phase.autoAdvanceEnabled} onChange={(n) => togglePhaseAuto(type.id, phase, n)} />
                          </td>
                          <td className="px-2 py-2.5">
                            <Toggle checked={phase.groupTicketsEnabled} onChange={(n) => togglePhaseGroups(type.id, phase, n)} />
                          </td>
                          <td className="py-2.5 pl-2 pr-3">
                            <div className="flex items-center justify-end gap-1">
                              {phase.groupTicketsEnabled && (
                                <button
                                  onClick={() => setExpandedPhase(expandedPhase === phase.id ? null : phase.id)}
                                  title="Group packages"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-mist-100"
                                >
                                  <Users2 className="h-4 w-4" />
                                  {expandedPhase === phase.id ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                </button>
                              )}
                              <button
                                onClick={() => setEditingPhase({ typeId: type.id, phase })}
                                title="Edit"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-mist-100 hover:text-ink-800"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => togglePhaseDisabled(type.id, phase)}
                                title={phase.status === "DISABLED" ? "Re-enable" : "Disable"}
                                className="rounded-md px-2 py-1 text-xs font-medium text-ink-600 hover:bg-mist-100"
                              >
                                {phase.status === "DISABLED" ? "Enable" : "Disable"}
                              </button>
                              <button
                                onClick={() => setPendingDeletePhase({ typeId: type.id, phaseId: phase.id })}
                                title="Delete"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {expandedPhase === phase.id && phase.groupTicketsEnabled && (
                          <tr>
                            <td colSpan={8} className="bg-mist-50 px-3 py-3">
                              <GroupPackagesEditor campaignId={campaignId} typeId={type.id} phase={phase} onChanged={load} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {phaseFormFor === type.id ? (
              <NewPhaseForm
                campaignId={campaignId}
                typeId={type.id}
                onDone={() => {
                  setPhaseFormFor(null);
                  load();
                }}
                onCancel={() => setPhaseFormFor(null)}
              />
            ) : (
              <button
                onClick={() => setPhaseFormFor(type.id)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-mist-300 px-3 py-2 text-xs font-medium text-ink-600 hover:border-brand-300 hover:text-brand-600"
              >
                <Plus className="h-3.5 w-3.5" /> Add Phase
              </button>
            )}
            {type.phases.length > 1 && (
              <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
                When a phase&apos;s window ends with tickets unsold, the leftovers are added to the next phase&apos;s
                allocation automatically — the seats exist either way, so they stay on sale at the new price rather
                than being retired with the old window. Auto-advance is the separate case: it starts the next phase
                early when this one sells out.
              </p>
            )}
          </div>
        ))
      )}

      <Modal
        open={!!pendingDeleteType}
        onClose={() => {
          setPendingDeleteType(null);
          setLayoutConflict(null);
        }}
        title="Delete Ticket Type"
      >
        {layoutConflict ? (
          <>
            <p className="text-sm font-medium text-ink-900">This ticket type is currently mapped to the seating layout.</p>
            <p className="mt-2 text-sm text-ink-600">
              {layoutConflict.zoneCount === 1 ? "One zone uses" : `${layoutConflict.zoneCount} zones use`} it:{" "}
              <span className="font-medium text-ink-800">{layoutConflict.zoneNames.join(", ")}</span>.
            </p>
            <p className="mt-2 text-sm text-ink-600">
              Continuing removes the mapping and deletes the ticket type. The {layoutConflict.zoneCount === 1 ? "zone stays" : "zones stay"} on
              the map, unmapped, ready to point at another ticket type.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setPendingDeleteType(null);
                  setLayoutConflict(null);
                }}
              >
                Cancel
              </Button>
              <Button variant="danger" onClick={() => confirmDeleteType(true)}>
                Remove mapping and delete
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-600">This removes the ticket type and every phase under it. Blocked if any phase has real orders.</p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPendingDeleteType(null)}>
                Cancel
              </Button>
              <Button variant="danger" onClick={() => confirmDeleteType(false)}>
                Delete
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* Seating layout lives under the ticket types, because a venue map is
          meaningless until there are ticket types to map zones to. Keyed on
          layoutRefreshKey so it remounts and refetches when a ticket type is
          added or removed above. */}
      <SeatingLayoutPanel key={layoutRefreshKey} campaignId={campaignId} />

      <Modal open={!!pendingDeletePhase} onClose={() => setPendingDeletePhase(null)} title="Delete Phase">
        <p className="text-sm text-ink-600">This removes the phase and its group packages. Blocked if it has real orders — disable it instead.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingDeletePhase(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDeletePhase}>
            Delete
          </Button>
        </div>
      </Modal>

      <Modal open={!!editingPhase} onClose={() => setEditingPhase(null)} title={`Edit Phase — ${editingPhase?.phase.name ?? ""}`}>
        {editingPhase && (
          <EditPhaseForm
            campaignId={campaignId}
            typeId={editingPhase.typeId}
            phase={editingPhase.phase}
            onDone={() => {
              setEditingPhase(null);
              load();
            }}
            onCancel={() => setEditingPhase(null)}
          />
        )}
      </Modal>

      <Modal open={!!gateEditFor} onClose={() => setGateEditFor(null)} title={`Gates — ${gateEditFor?.name ?? ""}`}>
        <p className="text-sm text-ink-600">
          Pick which gate(s) a {gateEditFor?.name} ticket may be scanned at. Leave none selected to allow check-in at any
          gate this event's staff can access.
        </p>
        {gates === null ? (
          <p className="mt-3 text-xs text-ink-500">Loading gates…</p>
        ) : gates.length === 0 ? (
          <p className="mt-3 text-xs text-ink-500">This event has no gates yet — add one from the event&apos;s Gates tab.</p>
        ) : (
          <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto rounded-lg border border-mist-200 p-2">
            {gates.map((g) => (
              <label key={g.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink-700 hover:bg-mist-50">
                <input type="checkbox" checked={gateEditSelection.includes(g.id)} onChange={() => toggleGateSelection(g.id)} />
                {g.name}
              </label>
            ))}
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setGateEditFor(null)}>
            Cancel
          </Button>
          <Button onClick={saveGateSelection} loading={savingGates}>
            Save
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function NewPhaseForm({ campaignId, typeId, onDone, onCancel }: { campaignId: string; typeId: string; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [allocation, setAllocation] = useState("");
  const [price, setPrice] = useState("");
  const [maxPerOrder, setMaxPerOrder] = useState("");
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [groupsEnabled, setGroupsEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description || undefined,
          scheduledStartAt: start,
          scheduledEndAt: end,
          allocation,
          price,
          maxPerOrder: maxPerOrder || undefined,
          autoAdvanceEnabled: autoAdvance,
          groupTicketsEnabled: groupsEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "Could not create phase.");
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-lg border border-mist-200 bg-mist-50 p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Phase name</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Early Bird" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Allocation</label>
          <Input type="number" value={allocation} onChange={(e) => setAllocation(e.target.value)} placeholder="1000" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Price (₹)</label>
          <Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="499" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Start (IST)</label>
          <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">End (IST)</label>
          <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Max tickets per order (optional)</label>
          <Input type="number" value={maxPerOrder} onChange={(e) => setMaxPerOrder(e.target.value)} placeholder="No limit" />
        </div>
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-ink-600">Description (optional)</label>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Shown to buyers under the phase name" />
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-xs font-medium text-ink-700">
          <input type="checkbox" checked={autoAdvance} onChange={(e) => setAutoAdvance(e.target.checked)} />
          Start next phase automatically when this one sells out
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-ink-700">
          <input type="checkbox" checked={groupsEnabled} onChange={(e) => setGroupsEnabled(e.target.checked)} />
          Enable group tickets
        </label>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Add Phase
        </Button>
      </div>
    </form>
  );
}

/** Edits an existing phase's own fields (name, window, price, allocation,
 *  etc.) via the same PATCH route the Auto-advance/Groups toggles and the
 *  Enable/Disable button already use — this just exposes the rest of what
 *  that route already accepts. Pausing/resuming and deleting stay on their
 *  own dedicated actions in the table row rather than living in this form:
 *  ACTIVE/SOLD_OUT/COMPLETED are computed by the server from the sale
 *  window and remaining stock, not something an admin sets directly. */
function EditPhaseForm({
  campaignId,
  typeId,
  phase,
  onDone,
  onCancel,
}: {
  campaignId: string;
  typeId: string;
  phase: Phase;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(phase.name);
  const [description, setDescription] = useState(phase.description || "");
  const [start, setStart] = useState(toLocalInputValue(phase.scheduledStartAt));
  const [end, setEnd] = useState(toLocalInputValue(phase.scheduledEndAt));
  const [allocation, setAllocation] = useState(String(phase.allocation));
  const [price, setPrice] = useState(String(phase.price));
  const [maxPerOrder, setMaxPerOrder] = useState(phase.maxPerOrder != null ? String(phase.maxPerOrder) : "");
  const [autoAdvance, setAutoAdvance] = useState(phase.autoAdvanceEnabled);
  const [groupsEnabled, setGroupsEnabled] = useState(phase.groupTicketsEnabled);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases/${phase.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: description.trim() || null,
          scheduledStartAt: start,
          scheduledEndAt: end,
          allocation,
          price,
          maxPerOrder: maxPerOrder || null,
          autoAdvanceEnabled: autoAdvance,
          groupTicketsEnabled: groupsEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "Could not update phase.");
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Phase name</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Early Bird" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">
            Allocation {phase.soldCount > 0 && <span className="font-normal text-ink-500">(min {phase.soldCount} — already sold/held)</span>}
          </label>
          <Input type="number" value={allocation} onChange={(e) => setAllocation(e.target.value)} placeholder="1000" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Price (₹)</label>
          <Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="499" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Max tickets per order (optional)</label>
          <Input type="number" value={maxPerOrder} onChange={(e) => setMaxPerOrder(e.target.value)} placeholder="No limit" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">Start (IST)</label>
          <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-600">End (IST)</label>
          <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-ink-600">Description (optional)</label>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Shown to buyers under the phase name" />
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-xs font-medium text-ink-700">
          <input type="checkbox" checked={autoAdvance} onChange={(e) => setAutoAdvance(e.target.checked)} />
          Start next phase automatically when this one sells out
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-ink-700">
          <input type="checkbox" checked={groupsEnabled} onChange={(e) => setGroupsEnabled(e.target.checked)} />
          Enable group tickets
        </label>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

function GroupPackagesEditor({ campaignId, typeId, phase, onChanged }: { campaignId: string; typeId: string; phase: Phase; onChanged: () => void }) {
  const [name, setName] = useState("");
  const [personCount, setPersonCount] = useState("");
  const [discountType, setDiscountType] = useState<GroupPackage["discountType"]>("FIXED_AMOUNT");
  const [discountValue, setDiscountValue] = useState("");
  const [finalPrice, setFinalPrice] = useState("");
  const [maxPerOrder, setMaxPerOrder] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases/${phase.id}/group-packages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          personCount,
          discountType,
          discountValue: discountType !== "CUSTOM_PRICE" ? discountValue : undefined,
          finalPrice: discountType === "CUSTOM_PRICE" ? finalPrice : undefined,
          maxPerOrder: maxPerOrder || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "Could not create group package.");
      setName("");
      setPersonCount("");
      setDiscountValue("");
      setFinalPrice("");
      setMaxPerOrder("");
      onChanged();
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(pkg: GroupPackage, next: boolean) {
    await fetch(`/api/campaigns/${campaignId}/ticket-types/${typeId}/phases/${phase.id}/group-packages/${pkg.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: next }),
    });
    onChanged();
  }

  return (
    <div className="space-y-3">
      {phase.groupPackages.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-mist-200 bg-white">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-mist-200 text-ink-500">
                <th className="py-2 pl-3 pr-2 font-medium">Package</th>
                <th className="px-2 py-2 font-medium">Tickets</th>
                <th className="px-2 py-2 font-medium">Normal total</th>
                <th className="px-2 py-2 font-medium">Group price</th>
                <th className="px-2 py-2 font-medium">Active</th>
              </tr>
            </thead>
            <tbody>
              {phase.groupPackages.map((pkg) => (
                <tr key={pkg.id} className="border-b border-mist-100 last:border-0">
                  <td className="py-2 pl-3 pr-2 font-medium text-ink-900">{pkg.name}</td>
                  <td className="px-2 py-2 text-ink-600">{pkg.personCount}</td>
                  <td className="px-2 py-2 text-ink-500 line-through">₹{phase.price * pkg.personCount}</td>
                  <td className="px-2 py-2 font-semibold text-ink-900">₹{pkg.finalPrice}</td>
                  <td className="px-2 py-2">
                    <Toggle checked={pkg.active} onChange={(n) => toggleActive(pkg, n)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form onSubmit={submit} className={cn("grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6 lg:items-end")}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group of 5" />
        <Input type="number" value={personCount} onChange={(e) => setPersonCount(e.target.value)} placeholder="Tickets" />
        <select
          value={discountType}
          onChange={(e) => setDiscountType(e.target.value as GroupPackage["discountType"])}
          className="h-10 rounded-lg border border-mist-200 bg-white px-2 text-sm text-ink-900"
        >
          <option value="FIXED_AMOUNT">Fixed amount off</option>
          <option value="PERCENTAGE">Percentage off</option>
          <option value="CUSTOM_PRICE">Custom final price</option>
        </select>
        {discountType === "CUSTOM_PRICE" ? (
          <Input type="number" value={finalPrice} onChange={(e) => setFinalPrice(e.target.value)} placeholder="Final price ₹" />
        ) : (
          <Input type="number" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} placeholder={discountType === "PERCENTAGE" ? "% off" : "₹ off"} />
        )}
        <Input type="number" value={maxPerOrder} onChange={(e) => setMaxPerOrder(e.target.value)} placeholder="Max/order" />
        <Button type="submit" loading={saving} size="sm">
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </form>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
