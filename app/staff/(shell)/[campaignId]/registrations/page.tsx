"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { format } from "date-fns";
import { Check, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

type Registration = {
  id: string;
  fullName: string;
  mobile: string;
  corporateEmail: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CHECKED_IN";
  createdAt: string;
};

export default function StaffRegistrationsPage() {
  const params = useParams<{ campaignId: string }>();
  const [registrations, setRegistrations] = useState<Registration[] | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  async function load() {
    const res = await fetch(`/api/staff/campaigns/${params.campaignId}/registrations`);
    const data = await res.json();
    setRegistrations(data.registrations || []);
  }

  useEffect(() => {
    load();
  }, [params.campaignId]);

  async function decide(id: string, action: "APPROVE" | "REJECT") {
    setDecidingId(id);
    try {
      await fetch(`/api/staff/campaigns/${params.campaignId}/registrations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await load();
    } finally {
      setDecidingId(null);
    }
  }

  const pending = registrations?.filter((r) => r.status === "PENDING") ?? [];
  const decided = registrations?.filter((r) => r.status !== "PENDING") ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight text-ink-900">Registrations</h1>
        <p className="mt-1 text-sm text-ink-500">
          Registrations are approved automatically — reject one below if you need to revoke a ticket.
        </p>
      </div>

      {!registrations ? (
        <div className="py-16 text-center text-sm text-ink-500">Loading…</div>
      ) : (
        <>
          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
              Pending ({pending.length})
            </h2>
            {pending.length === 0 ? (
              <div className="rounded-xl2 border border-dashed border-mist-300 bg-white py-10 text-center text-sm text-ink-500">
                Nothing waiting on approval.
              </div>
            ) : (
              <div className="space-y-2">
                {pending.map((r) => (
                  <div key={r.id} className="rounded-xl2 border border-mist-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink-900">{r.fullName}</p>
                        <p className="text-xs text-ink-500">{r.mobile}</p>
                        {r.corporateEmail && <p className="truncate text-xs text-ink-500">{r.corporateEmail}</p>}
                        <p className="mt-1 text-[11px] text-ink-400">{format(new Date(r.createdAt), "dd MMM, HH:mm")}</p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <Button size="sm" variant="secondary" loading={decidingId === r.id} onClick={() => decide(r.id, "APPROVE")}>
                          <Check className="h-3.5 w-3.5" /> Approve
                        </Button>
                        <Button size="sm" variant="danger" disabled={decidingId === r.id} onClick={() => decide(r.id, "REJECT")}>
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {decided.length > 0 && (
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">Decided</h2>
              <div className="space-y-2">
                {decided.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-xl2 border border-mist-200 bg-white p-4">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink-900">{r.fullName}</p>
                      <p className="text-xs text-ink-500">{r.mobile}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge
                        tone={
                          r.status === "CHECKED_IN" ? "live" : r.status === "APPROVED" ? "neutral" : "danger"
                        }
                      >
                        {r.status === "CHECKED_IN" ? "Checked In" : r.status === "APPROVED" ? "Approved" : "Rejected"}
                      </Badge>
                      {r.status === "APPROVED" && (
                        <Button size="sm" variant="danger" disabled={decidingId === r.id} onClick={() => decide(r.id, "REJECT")}>
                          <X className="h-3.5 w-3.5" /> Reject
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
