import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import CorporatePortal from "@/components/corporate/CorporatePortal";
import { CORPORATE_COOKIE_NAME } from "@/lib/corporate/security";
import { getCorporateDashboard } from "@/lib/corporate/service";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Corporate portal | ${SITE.name}`,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function CorporatePortalPage() {
  const token = cookies().get(CORPORATE_COOKIE_NAME)?.value;
  const result = await getCorporateDashboard(token);

  if (!result.ok) {
    if (result.status === 401) {
      redirect("/corporate/login");
    }
    return (
      <main className="min-h-screen bg-[#FAFDFB] px-4 py-16">
        <div className="mx-auto max-w-lg rounded-2xl border border-gray-100 bg-white p-6 shadow-card">
          <h1 className="text-xl font-black text-gray-900">
            Corporate portal unavailable
          </h1>
          <p className="mt-2 text-sm text-gray-600">{result.error}</p>
          <Link
            href="/corporate/login"
            className="mt-4 inline-block text-sm font-bold text-[#146C36] hover:underline"
          >
            Try signing in again →
          </Link>
        </div>
      </main>
    );
  }

  return <CorporatePortal initialData={result.data} />;
}
