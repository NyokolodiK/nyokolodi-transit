import { NextResponse } from "next/server";
import {
  CORPORATE_COOKIE_NAME,
  CORPORATE_SESSION_SECONDS,
} from "@/lib/corporate/security";
import { verifyCorporateMagicLink } from "@/lib/corporate/service";

export const dynamic = "force-dynamic";

function loginRedirect(request: Request, error?: string) {
  const url = new URL("/corporate/login", request.url);
  if (error) url.searchParams.set("error", error);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  if (!token) {
    return loginRedirect(request, "This sign-in link is incomplete.");
  }

  const result = await verifyCorporateMagicLink({ token });
  if (!result.ok) {
    return loginRedirect(request, result.error);
  }

  const response = NextResponse.redirect(new URL("/corporate", request.url));
  response.cookies.set(CORPORATE_COOKIE_NAME, result.sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CORPORATE_SESSION_SECONDS,
  });
  return response;
}
