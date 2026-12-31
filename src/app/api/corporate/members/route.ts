import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/corporate/http";
import { readCorporateCookie } from "@/lib/corporate/security";
import { addCorporateMember } from "@/lib/corporate/service";

export async function POST(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const result = await addCorporateMember({
    token: readCorporateCookie(request),
    ...parsed.body,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      member: result.member,
      inviteSent: result.inviteSent,
      message: result.inviteSent
        ? "Member added and a sign-in link was emailed."
        : "Member added, but the invitation email could not be sent.",
    },
    { status: result.status }
  );
}
