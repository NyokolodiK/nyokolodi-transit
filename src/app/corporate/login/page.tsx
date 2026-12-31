import type { Metadata } from "next";
import CorporateLoginForm from "@/components/corporate/CorporateLoginForm";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Corporate portal sign in | ${SITE.name}`,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams?: { error?: string | string[] };
}

export default function CorporateLoginPage({ searchParams }: LoginPageProps) {
  const initialError =
    typeof searchParams?.error === "string" ? searchParams.error : undefined;
  return <CorporateLoginForm initialError={initialError} />;
}
