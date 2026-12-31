import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import DispatchDashboard from "@/components/dispatch/DispatchDashboard";
import {
  DISPATCH_COOKIE_NAME,
  verifyDispatchSessionToken,
} from "@/lib/dispatch/auth";
import { listDispatchBookingsForAdmin } from "@/lib/dispatch/service";

export const metadata: Metadata = {
  title: "Dispatch Dashboard | Nyokolodi Transit",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function DispatchPage() {
  const token = cookies().get(DISPATCH_COOKIE_NAME)?.value;
  if (!verifyDispatchSessionToken(token)) {
    redirect("/dispatch/login");
  }

  const result = await listDispatchBookingsForAdmin();
  return (
    <DispatchDashboard
      initialBookings={result.ok ? result.bookings : []}
      loadError={result.ok ? undefined : result.error}
    />
  );
}
