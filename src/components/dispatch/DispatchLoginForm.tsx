"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, LogIn } from "lucide-react";

export default function DispatchLoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/dispatch/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error || "Login failed.");
        return;
      }
      router.replace("/dispatch");
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-8 shadow-sm">
      <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF7EE] text-[#146C36]">
        <Lock className="h-6 w-6" />
      </div>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#199A3F]">
        Staff only
      </p>
      <h1 className="mt-1 text-2xl font-black tracking-tight text-gray-900">
        Dispatch Operations
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-gray-600">
        Sign in to manage bookings, assign drivers and review trip revenue.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="dispatch-password" className="mb-1.5 block text-xs font-semibold text-gray-700">
            Admin password
          </label>
          <input
            id="dispatch-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:border-[#146C36] focus:outline-none focus:ring-2 focus:ring-emerald-100"
            required
          />
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0E4D25] px-5 py-3 text-sm font-bold text-white hover:bg-[#09391A] disabled:opacity-60"
        >
          <LogIn className="h-4 w-4" />
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <Link
        href="/"
        className="mt-5 inline-block text-xs font-semibold text-[#146C36] underline underline-offset-2"
      >
        Back to website
      </Link>
    </div>
  );
}
