import { resolveActorFromCookies, broadcastOrganizationScope } from "@/lib/permissions";
import { listCampaignsForActor } from "@/lib/campaign-list";
import { EventsClient } from "./EventsClient";
import type { CampaignSummary } from "@/components/admin/CampaignCard";

// Server Component: the events list is fetched during SSR and shipped in the
// initial HTML, instead of the page mounting empty and fetching /api/campaigns
// on the client. organizationId (a platform admin narrowing to one partner's
// events via ?organizationId=) is read from the URL here. The /admin shell
// layout already guards the session.
export default async function EventsPage({
  searchParams,
}: {
  searchParams: { organizationId?: string };
}) {
  const organizationId = searchParams.organizationId ?? null;
  const actor = await resolveActorFromCookies();
  const campaigns = actor ? await listCampaignsForActor(actor, { organizationId }) : [];

  return <EventsClient initialCampaigns={campaigns as CampaignSummary[]} organizationId={organizationId} canSyncFotoowl={!!actor && !broadcastOrganizationScope(actor).restricted} />;
}
