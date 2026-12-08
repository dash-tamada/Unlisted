import { redirect } from "next/navigation";

/** Bare /admin/master-data always lands on the Bookings tab. */
export default function MasterDataIndexPage() {
  redirect("/admin/master-data/bookings");
}
