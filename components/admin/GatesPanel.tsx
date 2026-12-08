"use client";

import { useEffect, useState } from "react";
import { DoorOpen, Plus, Trash2, Users, X, Tags } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Toggle";
import { Modal } from "@/components/ui/Modal";

type GateStaffMember = { id: string; name: string; mobile: string };

type Gate = {
  id: string;
  name: string;
  code: string;
  description: string | null;
  active: boolean;
  staffCount: number;
  ticketCount: number;
  staff: GateStaffMember[];
  ticketTypes: { id: string; name: string }[];
};

type StaffOption = { id: string; name: string; mobile: string };

/** Entry-point management for a single event — "Gate A", "VIP Gate", etc.
 *  Ticket types pick which of these gates their holders may enter through
 *  (see the Tickets tab); this panel is also where an admin assigns Gate
 *  Staff to a specific gate, either by picking an existing account or
 *  creating a new one inline, without needing the separate Users page. */
export function GatesPanel({ campaignId }: { campaignId: string }) {
  const [gates, setGates] = useState<Gate[] | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  // "Manage Staff" modal — who can scan at this one gate.
  const [staffModalFor, setStaffModalFor] = useState<Gate | null>(null);
  const [allStaff, setAllStaff] = useState<StaffOption[] | null>(null);
  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [newName, setNewName] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [staffModalError, setStaffModalError] = useState<string | null>(null);

  // "Ticket types" modal — which tickets are valid at this one gate.
  const [ticketModalFor, setTicketModalFor] = useState<Gate | null>(null);
  const [allTicketTypes, setAllTicketTypes] = useState<{ id: string; name: string }[] | null>(null);
  const [selectedTicketIds, setSelectedTicketIds] = useState<Set<string>>(new Set());
  const [savingTickets, setSavingTickets] = useState(false);
  const [ticketModalError, setTicketModalError] = useState<string | null>(null);

  async function openTicketModal(gate: Gate) {
    setTicketModalFor(gate);
    setTicketModalError(null);
    setSelectedTicketIds(new Set(gate.ticketTypes.map((t) => t.id)));
    setAllTicketTypes(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/ticket-types`);
      const data = await res.json().catch(() => null);
      setAllTicketTypes((data?.ticketTypes || []).map((t: { id: string; name: string }) => ({ id: t.id, name: t.name })));
    } catch {
      setAllTicketTypes([]);
    }
  }

  async function saveTicketTypes() {
    if (!ticketModalFor) return;
    setSavingTickets(true);
    setTicketModalError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/gates/${ticketModalFor.id}/ticket-types`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketTypeIds: [...selectedTicketIds] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTicketModalError(data.error || "Could not save ticket mapping.");
        return;
      }
      setTicketModalFor(null);
      await load();
    } finally {
      setSavingTickets(false);
    }
  }

  async function load(): Promise<Gate[]> {
    const res = await fetch(`/api/campaigns/${campaignId}/gates`);
    const data = await res.json().catch(() => null);
    const next: Gate[] = data?.gates || [];
    setGates(next);
    return next;
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 1) return setError("Enter a gate name.");
    if (code.trim().length < 1) return setError("Enter a short gate code.");
    setCreating(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/gates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), code: code.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || "Could not create gate.");
      setName("");
      setCode("");
      await load();
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(gate: Gate, next: boolean) {
    setGates((prev) => (prev ? prev.map((g) => (g.id === gate.id ? { ...g, active: next } : g)) : prev));
    await fetch(`/api/campaigns/${campaignId}/gates/${gate.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: next }),
    });
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const res = await fetch(`/api/campaigns/${campaignId}/gates/${pendingDelete}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    setPendingDelete(null);
    if (!res.ok) {
      setError(data.error || "Could not delete gate.");
      return;
    }
    await load();
  }

  async function openStaffModal(gate: Gate) {
    setStaffModalFor(gate);
    setStaffModalError(null);
    setSelectedExistingId("");
    setNewName("");
    setNewMobile("");
    setAllStaff(null);
    const res = await fetch(`/api/staff-users`);
    const data = await res.json().catch(() => null);
    setAllStaff((data?.staff || []).map((s: { id: string; name: string; mobile: string }) => ({ id: s.id, name: s.name, mobile: s.mobile })));
  }

  /** Refetches gates and hands back the freshest copy of whichever gate the
   *  staff modal is open for, so the modal's own staff list stays in sync
   *  with what was just assigned/removed instead of showing a stale snapshot. */
  async function refreshOpenGate() {
    const fresh = await load();
    setStaffModalFor((current) => {
      if (!current) return current;
      return fresh.find((g) => g.id === current.id) ?? current;
    });
  }

  async function assignExisting() {
    if (!staffModalFor || !selectedExistingId) return;
    setStaffModalError(null);
    setAssigning(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/gates/${staffModalFor.id}/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId: selectedExistingId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setStaffModalError(data.error || "Could not assign that staff member.");
      setSelectedExistingId("");
      await refreshOpenGate();
    } finally {
      setAssigning(false);
    }
  }

  async function createAndAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!staffModalFor) return;
    setStaffModalError(null);
    if (newName.trim().length < 2) return setStaffModalError("Enter a name.");
    if (!/^\d{10}$/.test(newMobile.replace(/\D/g, ""))) return setStaffModalError("Enter a valid 10-digit mobile number.");
    setAssigning(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/gates/${staffModalFor.id}/staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), mobile: newMobile.replace(/\D/g, "") }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setStaffModalError(data.error || "Could not create that staff member.");
      setNewName("");
      setNewMobile("");
      await refreshOpenGate();
    } finally {
      setAssigning(false);
    }
  }

  async function removeStaff(staffId: string) {
    if (!staffModalFor) return;
    setStaffModalError(null);
    await fetch(`/api/campaigns/${campaignId}/gates/${staffModalFor.id}/staff/${staffId}`, { method: "DELETE" });
    await refreshOpenGate();
  }

  const assignedIds = new Set((staffModalFor?.staff ?? []).map((s) => s.id));
  const assignableStaff = (allStaff ?? []).filter((s) => !assignedIds.has(s.id));

  return (
    <div className="space-y-4">
      <div className="rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <DoorOpen className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="font-display text-base font-semibold text-ink-900">Gates</h3>
            <p className="text-xs text-ink-500">Entry points for this event — assign ticket types and Gate Staff to specific gates.</p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Gate name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gate A, VIP Gate" />
          </div>
          <div className="sm:w-48">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Internal code</label>
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. GATE_A" />
          </div>
          <Button type="submit" loading={creating}>
            <Plus className="h-4 w-4" /> Add Gate
          </Button>
        </form>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="py-3 pl-4 pr-3 font-medium">Gate</th>
              <th className="px-3 py-3 font-medium">Code</th>
              <th className="px-3 py-3 font-medium">Staff</th>
              <th className="px-3 py-3 font-medium">Tickets scanned</th>
              <th className="px-3 py-3 font-medium">Active</th>
              <th className="py-3 pl-3 pr-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!gates || gates.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-ink-500">
                  {gates === null ? "Loading…" : "No gates yet — add one above."}
                </td>
              </tr>
            ) : (
              gates.map((gate) => (
                <tr key={gate.id} className="border-b border-mist-100 last:border-0">
                  <td className="py-3 pl-4 pr-3 font-medium text-ink-900">{gate.name}</td>
                  <td className="px-3 py-3 font-mono text-xs text-ink-600">{gate.code}</td>
                  <td className="px-3 py-3">
                    <button
                      onClick={() => openStaffModal(gate)}
                      className="rounded-md px-1.5 py-1 text-ink-600 underline decoration-mist-300 underline-offset-2 hover:bg-mist-100 hover:text-ink-900"
                    >
                      {gate.staffCount}
                    </button>
                  </td>
                  <td className="px-3 py-3 text-ink-600">{gate.ticketCount}</td>
                  <td className="px-3 py-3">
                    <Toggle checked={gate.active} onChange={(next) => toggleActive(gate, next)} />
                  </td>
                  <td className="py-3 pl-3 pr-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => openTicketModal(gate)}
                        title="Map ticket types"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-mist-100 hover:text-ink-900"
                      >
                        <Tags className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => openStaffModal(gate)}
                        title="Manage staff"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-mist-100 hover:text-ink-900"
                      >
                        <Users className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setPendingDelete(gate.id)}
                        title="Delete"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal open={!!pendingDelete} onClose={() => setPendingDelete(null)} title="Delete Gate">
        <p className="text-sm text-ink-600">This removes the gate. If tickets have already been scanned there, deletion is blocked — disable it instead.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDelete}>
            Delete
          </Button>
        </div>
      </Modal>

      <Modal open={!!staffModalFor} onClose={() => setStaffModalFor(null)} title={`Staff — ${staffModalFor?.name ?? ""}`}>
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-medium text-ink-600">Assigned to this gate</p>
            {!staffModalFor || staffModalFor.staff.length === 0 ? (
              <p className="rounded-lg bg-mist-50 px-3 py-3 text-xs text-ink-500">No one's assigned yet.</p>
            ) : (
              <div className="space-y-1.5">
                {staffModalFor.staff.map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-lg border border-mist-200 px-3 py-2">
                    <div>
                      <p className="text-sm font-medium text-ink-900">{s.name}</p>
                      <p className="text-xs text-ink-500">{s.mobile}</p>
                    </div>
                    <button
                      onClick={() => removeStaff(s.id)}
                      title="Remove from this gate"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-mist-200 pt-4">
            <p className="mb-1.5 text-xs font-medium text-ink-600">Assign an existing staff member</p>
            {allStaff === null ? (
              <p className="text-xs text-ink-500">Loading…</p>
            ) : assignableStaff.length === 0 ? (
              <p className="text-xs text-ink-500">No other staff accounts to assign — create one below.</p>
            ) : (
              <div className="flex items-center gap-2">
                <select
                  value={selectedExistingId}
                  onChange={(e) => setSelectedExistingId(e.target.value)}
                  className="h-10 flex-1 rounded-lg border border-mist-200 bg-white px-2 text-sm text-ink-900"
                >
                  <option value="">Select staff…</option>
                  {assignableStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.mobile}
                    </option>
                  ))}
                </select>
                <Button onClick={assignExisting} loading={assigning} disabled={!selectedExistingId}>
                  Assign
                </Button>
              </div>
            )}
          </div>

          <form onSubmit={createAndAssign} className="border-t border-mist-200 pt-4">
            <p className="mb-1.5 text-xs font-medium text-ink-600">Or create a new Gate Staff account</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name" className="flex-1" />
              <Input
                value={newMobile}
                onChange={(e) => setNewMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="10-digit mobile"
                inputMode="numeric"
                className="sm:w-40"
              />
              <Button type="submit" loading={assigning}>
                Create &amp; Assign
              </Button>
            </div>
          </form>

          {staffModalError && <p className="text-sm text-danger">{staffModalError}</p>}

          <div className="flex justify-end pt-2">
            <Button variant="secondary" onClick={() => setStaffModalFor(null)}>
              Done
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!ticketModalFor} onClose={() => setTicketModalFor(null)} title={`Ticket Types — ${ticketModalFor?.name ?? ""}`}>
        <p className="text-sm text-ink-600">
          Which ticket types&apos; holders may enter through this gate. Leaving all unchecked means the gate
          accepts every ticket type.
        </p>
        <div className="mt-4 space-y-2">
          {allTicketTypes === null ? (
            <p className="text-sm text-ink-500">Loading ticket types…</p>
          ) : allTicketTypes.length === 0 ? (
            <p className="text-sm text-ink-500">This event has no ticket types yet — add them in the Tickets tab.</p>
          ) : (
            allTicketTypes.map((t) => {
              const checked = selectedTicketIds.has(t.id);
              return (
                <label key={t.id} className="flex items-center gap-2.5 rounded-lg border border-mist-200 p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      setSelectedTicketIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(t.id);
                        else next.delete(t.id);
                        return next;
                      });
                    }}
                  />
                  <span className="font-medium text-ink-800">{t.name}</span>
                </label>
              );
            })
          )}
        </div>
        {ticketModalError && <p className="mt-2 text-sm text-danger">{ticketModalError}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setTicketModalFor(null)}>
            Cancel
          </Button>
          <Button loading={savingTickets} onClick={saveTicketTypes} disabled={allTicketTypes === null}>
            Save
          </Button>
        </div>
      </Modal>
    </div>
  );
}
