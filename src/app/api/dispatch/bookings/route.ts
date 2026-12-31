import { NextResponse } from "next/server";
import { isDispatchRequestAuthorized } from "@/lib/dispatch/auth";
import { listDispatchBookingsForAdmin } from "@/lib/dispatch/service";
import { computeDispatchMetrics } from "@/lib/dispatch/operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isDispatchRequestAuthorized(request)) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const filters = {
    status: searchParams.get("status"),
    query: searchParams.get("q"),
  };

  const all = await listDispatchBookingsForAdmin({}, {});
  if (!all.ok) {
    return NextResponse.json({ error: all.error }, { status: all.status });
  }
  const filtered = await listDispatchBookingsForAdmin(filters, {});
  if (!filtered.ok) {
    return NextResponse.json({ error: filtered.error }, { status: filtered.status });
  }

  return NextResponse.json({
    ok: true,
    bookings: filtered.bookings,
    metrics: computeDispatchMetrics(all.bookings),
  });
}
