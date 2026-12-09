import { NextResponse } from "next/server";
import { getMissingGoogleEnvKeys } from "@/lib/integrations/google";
import { getIntakeRunById } from "@/lib/persistence";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { syncIntakeRun } from "@/lib/sync";

export async function POST(
  _request: Request,
  context: { params: Promise<{ runId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase must be configured to sync persisted runs." },
      { status: 503 }
    );
  }

  try {
    const { supabase, userId } = await getAuthenticatedUser();
    if (!supabase || !userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }

    const { runId } = await context.params;
    const existing = await getIntakeRunById(supabase, runId);
    if (!existing) {
      return NextResponse.json({ error: "Intake run not found" }, { status: 404 });
    }

    const { run, outcome } = await syncIntakeRun(supabase, runId);
    return NextResponse.json({
      ok: true,
      run,
      syncState: outcome.syncState,
      mode: outcome.mode,
      missingEnvKeys: outcome.mode === "dry_run" ? getMissingGoogleEnvKeys() : [],
      events: outcome.events,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to sync intake run";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
