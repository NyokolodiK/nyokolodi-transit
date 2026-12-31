import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/corporate/http";
import { isCorporateAdminRequest } from "@/lib/corporate/security";
import { bootstrapCorporateAccount } from "@/lib/corporate/service";

/** Staff-only endpoint: create a corporate account and its first admin. */
export async function POST(request: Request) {
  if (!isCorporateAdminRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized." },
      { status: 401 }
    );
  }
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const result = await bootstrapCorporateAccount(parsed.body);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      account: result.account,
      admin: result.admin,
      inviteSent: result.inviteSent,
    },
    { status: result.status }
  );
}
