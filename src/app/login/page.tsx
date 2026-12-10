"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const supabase = createBrowserSupabaseClient();
      if (mode === "signup") {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpErr) {
          setError(signUpErr.message);
          return;
        }
        if (data.session) {
          router.push("/dashboard");
          router.refresh();
          return;
        }
        setNotice(
          "Account created. Check your email inbox to confirm your address, or disable 'Confirm email' in Supabase Auth settings for instant local testing."
        );
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) {
          setError(signInErr.message);
          return;
        }
        router.push("/dashboard");
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#D9DEE7] rounded-2xl p-6 shadow-sm space-y-5">
        <div>
          <span className="inline-block text-[11px] font-semibold uppercase tracking-wide px-2.5 py-1 rounded bg-[#13243B] text-white">
            Ops Intake Integrator
          </span>
          <h1 className="text-xl font-semibold text-[#13243B] mt-3">
            {mode === "signin" ? "Sign in to your locked workspace" : "Create your workspace account"}
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Protected by Supabase Auth + Postgres Row-Level Security so each company sees only its own intake history.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 bg-[#F2F4F7] p-1 rounded-lg text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError("");
              setNotice("");
            }}
            className={`py-2 rounded-md transition cursor-pointer ${
              mode === "signin" ? "bg-white text-[#13243B] shadow-xs" : "text-[#64748B]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError("");
              setNotice("");
            }}
            className={`py-2 rounded-md transition cursor-pointer ${
              mode === "signup" ? "bg-white text-[#13243B] shadow-xs" : "text-[#64748B]"
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[#13243B] mb-1">Work Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="w-full text-sm border border-[#D9DEE7] rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#13243B]/20"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#13243B] mb-1">Password</label>
            <input
              required
              minLength={6}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full text-sm border border-[#D9DEE7] rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#13243B]/20"
            />
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          {notice && (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#13243B] hover:bg-[#1e3556] disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-lg transition cursor-pointer"
          >
            {loading
              ? "Working..."
              : mode === "signin"
              ? "Sign In"
              : "Create Account & Workspace"}
          </button>
        </form>
      </div>
    </main>
  );
}
