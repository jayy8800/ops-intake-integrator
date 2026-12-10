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
    <main className="min-h-screen bg-[#FAFAFB] bg-dot-grid flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[420px] space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-900 transition"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5M12 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Back to Live Demo
          </Link>
          <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-full">
            RLS Isolated
          </span>
        </div>

        <div className="card-elevated rounded-2xl border border-slate-200/80 p-7 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-slate-950 text-white flex items-center justify-center shadow-xs">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path
                    d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <span className="font-semibold text-sm tracking-tight text-slate-950">
                Ops Intake Integrator
              </span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-950 pt-1">
              {mode === "signin" ? "Sign in to your workspace" : "Create your workspace"}
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              Protected by Supabase Auth and Postgres Row-Level Security so each workspace sees
              only its own intake runs and audit logs.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError("");
                setNotice("");
              }}
              className={`py-2 rounded-lg transition cursor-pointer ${
                mode === "signin"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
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
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Work Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full text-sm bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-950/10 focus:border-slate-400 transition"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">Password</label>
              <input
                required
                minLength={6}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full text-sm bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-950/10 focus:border-slate-400 transition"
              />
            </div>

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200/80 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}

            {notice && (
              <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-xl px-3.5 py-2.5">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium py-2.5 rounded-xl shadow-xs transition cursor-pointer"
            >
              {loading
                ? "Authenticating..."
                : mode === "signin"
                  ? "Sign In to Workspace"
                  : "Create Locked Workspace"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
