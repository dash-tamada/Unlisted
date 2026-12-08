import { APPROVAL_BLOCKS_SALE } from "./permissions-constants";

type SellabilityCampaign = {
  organizationId: string | null;
  approvalStatus: string;
  salesPaused: boolean;
  storefrontVisible?: boolean;
  organization?: { status: string } | null;
};

/** Independent, server-side re-verification that an org-owned event may
 *  actually sell tickets or accept registrations right now (spec section
 *  14) — every public campaign/ticket/checkout/registration route calls
 *  this in addition to its own `campaign.status !== "LIVE"` check, never
 *  relying on the admin UI having hidden the Go Live toggle or a
 *  "Submit for Approval" button as the only thing standing between an
 *  unapproved event and a real sale. Returns null when the campaign is
 *  clear to sell, or a user-facing message when it must be blocked.
 *
 *  A platform-owned campaign (organizationId null) has no approval concept
 *  at all — status === "LIVE" is the whole story for those, same as
 *  before this feature existed, so this always returns null for them. */
export function campaignBlockedReason(campaign: SellabilityCampaign): string | null {
  // Storefront visibility is the admin's explicit "hide this event" switch and
  // applies to EVERY event (platform- or partner-owned), so it's checked
  // before the platform-owned early return below. When hidden, the event page,
  // registration and checkout all treat it as unavailable.
  if (campaign.storefrontVisible === false) {
    return "This event is not currently available.";
  }

  if (!campaign.organizationId) return null;

  // The explicit Super Admin override (part of "Suspend Account + Pause
  // All Live Events") — set directly on the campaign, so it takes effect
  // immediately without needing the organization row re-fetched.
  if (campaign.salesPaused) {
    return "Ticket sales for this event are currently paused.";
  }

  // Defense in depth: campaign.status should already be non-LIVE for
  // anything that was never approved (the Go Live route refuses to flip
  // status without an APPROVED/PENDING_REAPPROVAL approvalStatus) — but a
  // Super Admin can still revoke approval (reject/request changes) on an
  // event that is already live, and this must stop sales immediately
  // rather than waiting for someone to also flip Go Live off.
  if ((APPROVAL_BLOCKS_SALE as readonly string[]).includes(campaign.approvalStatus)) {
    return "This event is not currently available.";
  }

  // A fully DISABLED partner account can never sell, regardless of
  // anything set on the campaign itself — this is the harder, more final
  // state distinguished from SUSPENDED (see spec section 22: "Suspend
  // Account Only" deliberately does NOT touch already-live sales, but a
  // DISABLED partner is fully deactivated).
  if (campaign.organization?.status === "DISABLED") {
    return "This event is not currently available.";
  }

  return null;
}
