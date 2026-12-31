"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Mail } from "lucide-react";

async function postJson(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    message?: string;
  };
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || "Something went wrong. Please try again.");
  }
  return data;
}

export default function CorporateLoginForm({
  initialError,
}: {
  initialError?: string;
}) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState(initialError ?? "");
  const [message, setMessage] = useState("");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    setStatus("sending");
    try {
      const data = await postJson("/api/corporate/auth/request", { email });
      setStatus("sent");
      setMessage(
        data.message ||
          "If that email belongs to a corporate account, a secure sign-in link is on its way."
      );
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "Could not send link.");
    }
  }

  return (
    <main className="min-h-screen bg-[#FAFDFB] px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F5EE] text-[#146C36] mb-3">
            <Building2 className="h-6 w-6" />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#146C36]">
            Nyokolodi Transit
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-gray-900">
            Corporate travel portal
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Sign in with your work email to book trips, manage cost centres and
            view monthly statements.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white border border-gray-100 rounded-2xl p-5 sm:p-6 shadow-card"
        >
          {error ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}
          {message ? (
            <div
              role="status"
              className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              {message}
            </div>
          ) : null}

          <label
            htmlFor="corporate-email"
            className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5"
          >
            Work email
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              id="corporate-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.co.za"
              className="w-full rounded-xl border border-gray-200 bg-white py-3 pl-10 pr-3 text-sm text-gray-900 outline-none focus:border-[#146C36] focus:ring-2 focus:ring-[#146C36]/20"
            />
          </div>

          <button
            type="submit"
            disabled={status === "sending"}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#146C36] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0E4D25] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {status === "sending" ? "Sending link…" : "Email me a sign-in link"}
            <ArrowRight className="h-4 w-4" />
          </button>

          <p className="mt-4 text-xs leading-relaxed text-gray-500">
            We use secure, single-use links that expire in 15 minutes. No
            password to remember.
          </p>
        </form>

        <p className="mt-6 text-center text-sm text-gray-600">
          <Link href="/" className="font-semibold text-[#146C36] hover:underline">
            ← Back to Nyokolodi Transit
          </Link>
        </p>
      </div>
    </main>
  );
}
