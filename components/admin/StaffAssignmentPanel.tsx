"use client";

import { useEffect, useState, type ReactNode } from "react";
import { UserPlus, X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

type StaffRef = { id: string; name: string; mobile: string };

/**
 * Lets an admin assign existing StaffUsers to this campaign (so they show
 * up at /staff once the relevant feature toggle is on), or create a brand
 * new staff account inline. Shared between the Walk-in Desk and Event
 * Registration panels since both need the same "who's allowed to work this
 * desk / scan this door" concept.
 */
export function StaffAssignmentPanel({
  campaignId,
  title = "Assigned Staff",
  description,
}: {
  campaignId: string;
  title?: string;
  description?: ReactNode;
}) {
  const [assigned, setAssigned] = useState<StaffRef[] | null>(null);
  const [allStaff, setAllStaff] = useState<StaffRef[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch(`/api/campaigns/${campaignId}/staff`);
    const data = await res.json();
    setAssigned(data.assigned || []);
    setAllStaff(data.allStaff || []);
  }

  useEffect(() => {
    load();
  }, [campaignId]);

  const unassigned = allStaff.filter((s) => !assigned?.some((a) => a.id === s.id));

  async function assignStaff(staffId: string) {
    setError(null);
    const res = await fetch(`/api/campaigns/${campaignId}/staff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not assign staff member.");
      return;
    }
    setSelectedStaffId("");
    await load();
  }

  async function unassignStaff(staffId: string) {
    await fetch(`/api/campaigns/${campaignId}/staff?staffId=${staffId}`, { method: "DELETE" });
    await load();
  }

  async function createAndAssign() {
    setError(null);
    if (newName.trim().length < 2) {
      setError("Enter the staff member's name.");
      return;
    }
    if (!/^\d{10}$/.test(newMobile.trim())) {
      setError("Enter a 10-digit mobile number, numbers only.");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/staff-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), mobile: newMobile.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create staff account.");
        return;
      }
      await assignStaff(data.staff.id);
      setNewName("");
      setNewMobile("");
      setShowNewForm(false);
    } catch {
      setError("Could not create staff account.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="rounded-xl2 border border-mist-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-semibold text-ink-900">{title}</h3>
        <span className="text-xs text-ink-500">{assigned?.length ?? 0} assigned</span>
      </div>
      <p className="mt-1 text-xs text-ink-500">
        {description ?? (
          <>
            Staff sign in at <span className="font-mono text-ink-700">/staff</span> with their mobile number + an SMS
            code, and only see events they&apos;re assigned to here.
          </>
        )}
      </p>

      <div className="mt-4 space-y-2">
        {assigned === null ? (
          <p className="text-xs text-ink-500">Loading…</p>
        ) : assigned.length === 0 ? (
          <p className="rounded-lg border border-dashed border-mist-300 px-3.5 py-3 text-xs text-ink-500">
            No staff assigned yet.
          </p>
        ) : (
          assigned.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-lg border border-mist-200 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink-900">{s.name}</p>
                <p className="truncate font-mono text-xs text-ink-500">{s.mobile}</p>
              </div>
              <button
                onClick={() => unassignStaff(s.id)}
                title="Unassign"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      {error && <p className="mt-3 text-xs text-danger">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {unassigned.length > 0 && (
          <div className="flex flex-1 gap-2">
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
            >
              <option value="">Assign existing staff…</option>
              {unassigned.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.mobile})
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              disabled={!selectedStaffId}
              onClick={() => assignStaff(selectedStaffId)}
            >
              Assign
            </Button>
          </div>
        )}
        <Button variant="ghost" size="sm" onClick={() => setShowNewForm((v) => !v)}>
          <UserPlus className="h-3.5 w-3.5" /> New staff member
        </Button>
      </div>

      {showNewForm && (
        <div className="mt-3 space-y-2 rounded-xl border border-mist-200 p-3.5">
          <Input placeholder="Full name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <div className="flex items-center gap-2">
            <span className="flex h-10 items-center rounded-lg border border-mist-200 bg-mist-50 px-3 text-sm text-ink-600">
              +91
            </span>
            <Input
              placeholder="9876543210"
              inputMode="numeric"
              value={newMobile}
              onChange={(e) => setNewMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
              className="flex-1"
            />
          </div>
          <Button size="sm" onClick={createAndAssign} loading={creating}>
            Create & Assign
          </Button>
        </div>
      )}
    </div>
  );
}
