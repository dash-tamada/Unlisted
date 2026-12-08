import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { FaceSearchGallery } from "@/components/public/FaceSearchGallery";
import { StorefrontHeader } from "@/components/public/StorefrontHeader";
import { Footer } from "@/components/public/Footer";

export const dynamic = "force-dynamic";
export const metadata = { title: "Find your pics | UNLISTEDD", robots: { index: false, follow: false } };

export default async function EventPhotosPage({ params }: { params: { code: string } }) {
  const event = await prisma.campaign.findUnique({ where: { code: params.code.toUpperCase() }, select: { code: true, name: true, goLiveAt: true, deletedAt: true, standaloneActivity: true } });
  if (!event?.goLiveAt || event.deletedAt || event.standaloneActivity) notFound();
  return <div className="min-h-dvh bg-background text-on-background"><StorefrontHeader /><main className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><Link href={`/campaign/${event.code}/event`} className="text-sm text-on-surface-variant">← Back to event</Link><h1 className="mb-7 mt-5 font-editorial text-3xl text-on-surface">{event.name}</h1><FaceSearchGallery code={event.code} eventName={event.name} /></main><Footer /></div>;
}
