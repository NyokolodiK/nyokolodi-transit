import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import DispatchLoginForm from "@/components/dispatch/DispatchLoginForm";
import {
  DISPATCH_COOKIE_NAME,
  verifyDispatchSessionToken,
} from "@/lib/dispatch/auth";

export const metadata: Metadata = {
  title: "Dispatch Login | Nyokolodi Transit",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function DispatchLoginPage() {
  const token = cookies().get(DISPATCH_COOKIE_NAME)?.value;
  if (verifyDispatchSessionToken(token)) {
    redirect("/dispatch");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAFDFB] px-4 py-12">
      <DispatchLoginForm />
    </main>
  );
}
