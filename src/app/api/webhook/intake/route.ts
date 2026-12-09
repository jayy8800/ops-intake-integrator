import { NextResponse } from "next/server";
import { extractWithAiOrFallback } from "@/lib/ai-extractor";
import { saveVerifiedIntakeRun } from "@/lib/persistence";
import { IntakeInputSchema } from "@/lib/schemas";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { syncIntakeRun } from "@/lib/sync";
import { verifyExtraction } from "@/lib/verifier";
import { lookupActiveWebhookKey } from "@/lib/webhook-keys";

export async function POST(request: Request) {
  const adminSupabase = createAdminSupabaseClient();
  if (!adminSupabase) {
    return NextResponse.json(
      { error: "Inbound webhooks require SUPABASE_SERVICE_ROLE_KEY on the server." },
      { status: 503 }
    );
  }

  const rawKey = request.headers.get("x-webhook-key");
  if (!rawKey) {
    return NextResponse.json({ error: "Missing x-webhook-key header." }, { status: 401 });
  }

  try {
    const keyRecord = await lookupActiveWebhookKey(adminSupabase, rawKey);
    if (!keyRecord) {
      return NextResponse.json({ error: "Invalid or revoked webhook key." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsedInput = IntakeInputSchema.safeParse(rawBody);
    if (!parsedInput.success) {
      return NextResponse.json(
        {
          error: "Invalid intake payload",
          issues: parsedInput.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }

    const { extracted, engine: extractionEngine } = await extractWithAiOrFallback(parsedInput.data);
    const verified = verifyExtraction(parsedInput.data, extracted);

    const { runId, deduplicated } = await saveVerifiedIntakeRun(adminSupabase, {
      workspaceId: keyRecord.workspaceId,
      ownerUserId: keyRecord.ownerUserId,
      input: parsedInput.data,
      verified,
    });

    const { run, outcome } = await syncIntakeRun(adminSupabase, runId);

    return NextResponse.json(
      {
        ok: true,
        runId,
        deduplicated,
        extractionEngine,
        status: verified.overallStatus,
        syncState: outcome.syncState,
        mode: outcome.mode,
        sheetRowRange: run.sheet_row_range ?? null,
        gmailDraftId: run.gmail_draft_id ?? null,
        events: outcome.events,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process webhook intake";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
