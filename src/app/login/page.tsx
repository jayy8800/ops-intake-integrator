"use client";

import React, { useState } from "react";
import Link from "next/link";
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
          "Account created. Check your email inbox to confirm your address, then sign in."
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
    <main className="min-h-screen bg-[#050608] text-zinc-100 relative flex flex-col items-center justify-center p-4 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-top bg-no-repeat opacity-80"
        style={{ backgroundImage: "url('/obsidian-backdrop.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050608]/50 via-[#050608]/60 to-[#050608]"
      />

      <div className="relative z-10 w-full max-w-[420px] space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5M12 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Back to Live Sandbox
          </Link>
          <span className="font-mono text-[10px] font-medium text-emerald-300 bg-[#0E2920] border border-[#1A4D3B] px-2.5 py-0.5 rounded-full">
            Private RLS Workspace
          </span>
        </div>

        <div className="obsidian-glass-window rounded-2xl p-7 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-full bg-[#1F242D] border border-white/20 flex items-center justify-center">
                <svg className="w-3.5 h-3.5 text-zinc-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M6.5 14.5 14.5 6.5M9 17.5 17.5 9M5 10.5 10.5 5" strokeLinecap="round" />
                </svg>
              </span>
              <span className="font-semibold text-sm tracking-tight text-zinc-100">
                Ops Intake
              </span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-white pt-1">
              {mode === "signin" ? "Sign in to your agency workspace" : "Create your agency workspace"}
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Protected by Supabase Auth and Postgres Row-Level Security so every agency sees only
              its own brand deals and staged drafts.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 bg-white/[0.04] border border-white/[0.08] p-1 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError("");
                setNotice("");
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === "signin"
                  ? "bg-[#1C212C] text-white border border-white/[0.12]"
                  : "text-zinc-500 hover:text-zinc-200"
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
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === "signup"
                  ? "bg-[#1C212C] text-white border border-white/[0.12]"
                  : "text-zinc-500 hover:text-zinc-200"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">Work Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@agency.com"
                className="w-full text-sm bg-white/[0.03] focus:bg-white/[0.05] border border-white/[0.10] focus:border-white/[0.24] rounded-xl px-3.5 py-2.5 text-zinc-100 placeholder:text-zinc-600 focus:outline-none transition"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">Password</label>
              <input
                required
                minLength={6}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full text-sm bg-white/[0.03] focus:bg-white/[0.05] border border-white/[0.10] focus:border-white/[0.24] rounded-xl px-3.5 py-2.5 text-zinc-100 placeholder:text-zinc-600 focus:outline-none transition"
              />
            </div>

            {error && (
              <div className="text-xs text-red-200 bg-[#2A1215] border border-[#6B242C] rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            {notice && (
              <div className="text-xs text-emerald-200 bg-[#0E2920] border border-[#1A4D3B] rounded-xl px-3.5 py-2.5">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-white hover:bg-zinc-200 disabled:opacity-60 text-[#050608] text-sm font-semibold py-2.5 rounded-xl transition cursor-pointer"
            >
              {loading
                ? "Authenticating..."
                : mode === "signin"
                  ? "Sign In to Workspace"
                  : "Create Private Workspace"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
