"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { UserPlus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import {
  ROLE_LABELS,
  ALL_STAFF_PERMISSIONS,
  STAFF_PERMISSION_LABELS,
  PARTNER_ASSIGNABLE_ROLES,
  type Role,
  type StaffPermission,
} from "@/lib/permissions-constants";

type User = {
  id: string;
  name: string;
  mobile: string;
  role: Role;
  organizationId: string | null;
  assignmentCount: number;
  gates: { id: string; name: string; campaignId: string }[];
  createdAt: string;
};
type CampaignOption = { id: string; name: string };
type GateOption = { id: string; name: string };

// Platform-admin-creatable roles. An EVENT_PARTNER account created here
// becomes the root of a brand-new organization (see the API route, which
// creates the Organization row automatically). PARTNER_ADMIN isn't
// creatable from this platform-wide view since it needs to be attached to
// an *existing* organization — an Event Partner adds their own
// PARTNER_ADMIN/STAFF/GATE_STAFF team members from their own portal below.
const PLATFORM_CREATABLE_ROLES: Role[] = ["STAFF", "ADMIN", "EVENT_PARTNER", "GATE_STAFF"];

// STAFF-role permission presets an Event Partner can pick from, matching the
// spec's "Event Manager" / "Support Staff" naming (spec section 18) — under
// the hood both are still just STAFF accounts with a STAFF_PERMISSIONS set,
// same architecture as before, so this is a UI convenience, not a new role.
const STAFF_PRESETS: { key: string; label: string; permissions: StaffPermission[] }[] = [
  { key: "event_manager", label: "Event Manager (create & edit events, manage tickets)", permissions: ["MANAGE_EVENTS", "MANAGE_TICKET_PHASES"] as StaffPermission[] },
  { key: "support_staff", label: "Support Staff (view only, no edit permissions)", permissions: [] },
  { key: "custom", label: "Custom — choose permissions", permissions: [] },
];

export default function UsersPage() {
  const router = useRouter();
  const [portalKind, setPortalKind] = useState<"platform" | "partner" | null>(null);
  const [users, setUsers] = useState<User[] | null>(null);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [role, setRole] = useState<Role>("STAFF");
  const [staffPreset, setStaffPreset] = useState("event_manager");
  const [permissions, setPermissions] = useState<StaffPermission[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[] | null>(null);
  const [campaignId, setCampaignId] = useState("");
  const [gates, setGates] = useState<GateOption[] | null>(null);
  const [gateIds, setGateIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const creatableRoles = portalKind === "partner" ? PARTNER_ASSIGNABLE_ROLES : PLATFORM_CREATABLE_ROLES;

  async function load() {
    const res = await fetch("/api/staff-users");
    const data = await res.json();
    setUsers(data.staff || []);
  }

  useEffect(() => {
    load();
    fetch("/api/admin/session")
      .then((r) => r.json())
      .then((d) => {
        const kind = d.kind === "partner" ? "partner" : "platform";
        setPortalKind(kind);
        setRole(kind === "partner" ? "PARTNER_ADMIN" : "STAFF");
      })
      .catch(() => setPortalKind("platform"));
  }, []);

  useEffect(() => {
    if (role !== "STAFF") return;
    const preset = STAFF_PRESETS.find((p) => p.key === staffPreset);
    if (preset && preset.key !== "custom") setPermissions(preset.permissions);
  }, [role, staffPreset]);

  useEffect(() => {
    if (role !== "GATE_STAFF" || campaigns) return;
    fetch("/api/campaigns")
      .then((r) => r.json())
      .then((d) => setCampaigns((d.campaigns || []).map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }))))
      .catch(() => setCampaigns([]));
  }, [role, campaigns]);

  useEffect(() => {
    setGates(null);
    setGateIds([]);
    if (!campaignId) return;
    fetch(`/api/campaigns/${campaignId}/gates`)
      .then((r) => r.json())
      .then((d) => setGates((d.gates || []).map((g: { id: string; name: string }) => ({ id: g.id, name: g.name }))))
      .catch(() => setGates([]));
  }, [campaignId]);

  function togglePermission(p: StaffPermission) {
    setPermissions((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  function toggleGate(id: string) {
    setGateIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError("Enter the user's full name.");
    if (!/^\d{10}$/.test(mobile.trim())) return setError("Enter a 10-digit mobile number, numbers only.");
    if (role === "GATE_STAFF" && (!campaignId || gateIds.length === 0)) {
      return setError("Choose an event and at least one gate for Gate Staff.");
    }
    setCreating(true);
    try {
      const res = await fetch("/api/staff-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          mobile: mobile.trim(),
          role,
          permissions: role === "STAFF" ? permissions : undefined,
          campaignId: role === "GATE_STAFF" ? campaignId : undefined,
          gateIds: role === "GATE_STAFF" ? gateIds : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error || "Could not create user account.");
      setName("");
      setMobile("");
      setRole(portalKind === "partner" ? "PARTNER_ADMIN" : "STAFF");
      setStaffPreset("event_manager");
      setPermissions([]);
      setCampaignId("");
      setGateIds([]);
      await load();
    } catch {
      setError("Could not create user account.");
    } finally {
      setCreating(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    await fetch(`/api/staff-users/${pendingDelete}`, { method: "DELETE" });
    setPendingDelete(null);
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink-900">
          {portalKind === "partner" ? "Staff" : "Users"}
        </h1>
        <p className="mt-1 text-sm text-ink-500">
          {portalKind === "partner"
            ? "Add Partner Admin, Event Manager / Support Staff, and Gate Staff accounts for your team. Everyone signs in with their mobile number and an SMS code, and only sees the events and gates you assign them to."
            : "Add Staff, Admin, Event Partner, and Gate Staff accounts. Everyone signs in with their mobile number and an SMS code. Admins can access the admin panel; other roles are scoped to their assigned events, organization, or gate. Click an Event Partner or Partner Admin row to view their company."}
        </p>
      </div>

      <form onSubmit={handleCreate} className="flex flex-col gap-3 rounded-xl2 border border-mist-200 bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Full name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="User's full name" />
          </div>
          <div className="flex-1">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Mobile number</label>
            <div className="flex items-center gap-2">
              <span className="flex h-10 items-center rounded-lg border border-mist-200 bg-mist-50 px-3 text-sm text-ink-600">+91</span>
              <Input
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                inputMode="numeric"
                placeholder="9876543210"
                className="flex-1"
              />
            </div>
          </div>
          <div className="lg:w-52">
            <label className="mb-1.5 block text-xs font-medium text-ink-600">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="h-10 w-full rounded-lg border border-mist-200 bg-white px-3 text-sm text-ink-900 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
            >
              {creatableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" loading={creating}>
            <UserPlus className="h-4 w-4" /> Add User
          </Button>
        </div>

        {role === "STAFF" && portalKind === "partner" && (
          <div className="rounded-lg border border-mist-200 bg-mist-50 p-3">
            <p className="mb-2 text-xs font-medium text-ink-600">Staff type</p>
            <div className="flex flex-wrap gap-3">
              {STAFF_PRESETS.map((p) => (
                <label key={p.key} className="flex items-center gap-1.5 text-xs text-ink-700">
                  <input type="radio" name="staffPreset" checked={staffPreset === p.key} onChange={() => setStaffPreset(p.key)} />
                  {p.label}
                </label>
              ))}
            </div>
            {staffPreset === "custom" && (
              <div className="mt-3 flex flex-wrap gap-3 border-t border-mist-200 pt-3">
                {ALL_STAFF_PERMISSIONS.map((p) => (
                  <label key={p} className="flex items-center gap-1.5 text-xs text-ink-700">
                    <input type="checkbox" checked={permissions.includes(p)} onChange={() => togglePermission(p)} />
                    {STAFF_PERMISSION_LABELS[p]}
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {role === "STAFF" && portalKind !== "partner" && (
          <div className="rounded-lg border border-mist-200 bg-mist-50 p-3">
            <p className="mb-2 text-xs font-medium text-ink-600">Permissions</p>
            <div className="flex flex-wrap gap-3">
              {ALL_STAFF_PERMISSIONS.map((p) => (
                <label key={p} className="flex items-center gap-1.5 text-xs text-ink-700">
                  <input type="checkbox" checked={permissions.includes(p)} onChange={() => togglePermission(p)} />
                  {STAFF_PERMISSION_LABELS[p]}
                </label>
              ))}
            </div>
          </div>
        )}

        {role === "GATE_STAFF" && (
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-mist-200 bg-mist-50 p-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Event</label>
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="h-10 w-full rounded-lg border border-mist-200 bg-white px-3 text-sm text-ink-900 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-400/30"
              >
                <option value="">{campaigns === null ? "Loading events…" : "Select an event"}</option>
                {(campaigns || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink-600">Assigned gate(s)</label>
              {!campaignId ? (
                <p className="pt-2 text-xs text-ink-500">Choose an event first.</p>
              ) : gates === null ? (
                <p className="pt-2 text-xs text-ink-500">Loading gates…</p>
              ) : gates.length === 0 ? (
                <p className="pt-2 text-xs text-ink-500">This event has no gates yet — add one from the event&apos;s Gates tab.</p>
              ) : (
                <div className="flex flex-wrap gap-3 pt-1.5">
                  {gates.map((g) => (
                    <label key={g.id} className="flex items-center gap-1.5 text-xs text-ink-700">
                      <input type="checkbox" checked={gateIds.includes(g.id)} onChange={() => toggleGate(g.id)} />
                      {g.name}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="overflow-x-auto rounded-xl2 border border-mist-200 bg-white">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead>
            <tr className="border-b border-mist-200 text-xs uppercase tracking-wide text-ink-500">
              <th className="py-3 pl-4 pr-3 font-medium">Name</th>
              <th className="px-3 py-3 font-medium">Mobile</th>
              <th className="px-3 py-3 font-medium">Role</th>
              <th className="px-3 py-3 font-medium">Assigned Events</th>
              <th className="px-3 py-3 font-medium">Gate</th>
              <th className="px-3 py-3 font-medium">Added</th>
              <th className="py-3 pl-3 pr-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {!users || users.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-ink-500">
                  {users === null ? "Loading…" : "No user accounts yet."}
                </td>
              </tr>
            ) : (
              users.map((user) => {
                const isPartnerRow = portalKind !== "partner" && (user.role === "EVENT_PARTNER" || user.role === "PARTNER_ADMIN") && user.organizationId;
                return (
                  <tr
                    key={user.id}
                    onClick={isPartnerRow ? () => router.push(`/admin/event-partners/${user.organizationId}`) : undefined}
                    className={`border-b border-mist-100 last:border-0 ${isPartnerRow ? "cursor-pointer hover:bg-mist-50" : ""}`}
                  >
                    <td className="py-3 pl-4 pr-3 font-medium text-ink-900">
                      {user.name}
                      {isPartnerRow && <span className="ml-2 text-xs font-normal text-brand-600">View company →</span>}
                    </td>
                    <td className="px-3 py-3 font-mono text-ink-600">{user.mobile}</td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-mist-100 px-2.5 py-1 text-xs font-semibold text-ink-700">{ROLE_LABELS[user.role]}</span>
                    </td>
                    <td className="px-3 py-3 text-ink-600">{user.role === "ADMIN" || user.role === "GATE_STAFF" ? "—" : user.assignmentCount}</td>
                    <td className="px-3 py-3 text-ink-600">{user.gates.length > 0 ? user.gates.map((g) => g.name).join(", ") : "—"}</td>
                    <td className="px-3 py-3 text-ink-600">{format(new Date(user.createdAt), "dd MMM yyyy")}</td>
                    <td className="py-3 pl-3 pr-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingDelete(user.id);
                        }}
                        title="Delete"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal open={!!pendingDelete} onClose={() => setPendingDelete(null)} title="Remove User">
        <p className="text-sm text-ink-600">This permanently removes the account and all of its platform access. This can&apos;t be undone.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirmDelete}>
            Remove
          </Button>
        </div>
      </Modal>
    </div>
  );
}
