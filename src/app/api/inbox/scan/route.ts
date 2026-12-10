import { NextResponse } from "next/server";
import { extractWithAiOrFallback } from "@/lib/ai-extractor";
import {
  fetchAndParseGmailMessage,
  listLabeledGmailMessageIds,
} from "@/lib/integrations/gmail-inbox";
import {
  exchangeRefreshToken,
  getGmailIntakeLabel,
  getGoogleOAuthConfig,
} from "@/lib/integrations/google";
import {
  ensureDefaultWorkspace,
  findExistingGmailMessageIds,
  saveVerifiedIntakeRun,
} from "@/lib/persistence";
import { IntakeInputSchema, PlaybookIdSchema } from "@/lib/schemas";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { syncIntakeRun } from "@/lib/sync";
import { verifyExtraction } from "@/lib/verifier";
import { lookupActiveWebhookKey } from "@/lib/webhook-keys";

const MAX_NEW_PER_SCAN = 3;

/**
 * Scans ONLY the dedicated Gmail intake label (default: "Ops-Intake") so private emails
 * are never touched. Deduplicates via gmail_message_id BEFORE running AI/Sheets/Drafts,
 * caps to max 3 new emails per click to prevent serverless timeouts, and creates threaded drafts.
 *
 * Auth modes:
 * 1) Signed-in user in /dashboard (Supabase cookie + RLS)
 * 2) External scheduler (GitHub Actions / cron-job.org) with x-cron-secret + x-webhook-key
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase must be configured before scanning live Gmail." },
      { status: 503 }
    );
  }

  const googleCfg = getGoogleOAuthConfig();
  if (!googleCfg) {
    return NextResponse.json(
      {
        error:
          "Google OAuth2 env vars are required (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_SHEET_ID).",
      },
      { status: 503 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    playbook?: string;
    autoSync?: boolean;
  };
  const playbookParsed = PlaybookIdSchema.safeParse(body.playbook || "b2b_quotes");
  const playbook = playbookParsed.success ? playbookParsed.data : "b2b_quotes";
  const autoSync = body.autoSync !== false;

  // Determine caller auth: external cron OR signed-in browser user
  const cronSecretEnv = process.env.CRON_SECRET?.trim();
  const providedCronSecret = request.headers.get("x-cron-secret")?.trim();
  const isCronAuth = Boolean(cronSecretEnv && providedCronSecret && providedCronSecret === cronSecretEnv);

  let dbClient;
  let workspaceId: string;
  let ownerUserId: string;

  try {
    if (isCronAuth) {
      const adminSupabase = createAdminSupabaseClient();
      const rawWebhookKey = request.headers.get("x-webhook-key");
      if (!adminSupabase || !rawWebhookKey) {
        return NextResponse.json(
          { error: "Cron scan requires SUPABASE_SERVICE_ROLE_KEY and x-webhook-key." },
          { status: 401 }
        );
      }
      const keyRec = await lookupActiveWebhookKey(adminSupabase, rawWebhookKey);
      if (!keyRec) {
        return NextResponse.json({ error: "Invalid or revoked x-webhook-key." }, { status: 401 });
      }
      dbClient = adminSupabase;
      workspaceId = keyRec.workspaceId;
      ownerUserId = keyRec.ownerUserId;
    } else {
      const { supabase, userId, email } = await getAuthenticatedUser();
      if (!supabase || !userId) {
        return NextResponse.json({ error: "Sign in required." }, { status: 401 });
      }
      const workspace = await ensureDefaultWorkspace(supabase, userId, email);
      dbClient = supabase;
      workspaceId = workspace.id;
      ownerUserId = userId;
    }

    const intakeLabel = getGmailIntakeLabel();
    const accessToken = await exchangeRefreshToken(googleCfg);
    const { messages: listed, labelName, connectedEmail } = await listLabeledGmailMessageIds({
      accessToken,
      label: intakeLabel,
      maxResults: 10,
    });

    if (listed.length === 0) {
      return NextResponse.json({
        ok: true,
        label: labelName,
        connectedEmail,
        foundInLabel: 0,
        imported: 0,
        skippedDuplicates: 0,
        runs: [],
        errors: [],
      });
    }

    const existingIds = await findExistingGmailMessageIds(
      dbClient,
      workspaceId,
      listed.map((m) => m.id)
    );

    const newMessages = listed.filter((m) => !existingIds.has(m.id)).slice(0, MAX_NEW_PER_SCAN);
    const skippedDuplicates = listed.filter((m) => existingIds.has(m.id)).length;

    const importedRuns: Array<{
      runId: string;
      subject: string;
      status: string;
      syncState: string;
      attachmentFilename: string | null;
      gmailMessageId: string;
    }> = [];
    const errors: string[] = [];

    for (const msgRef of newMessages) {
      try {
        const parsedEmail = await fetchAndParseGmailMessage({
          accessToken,
          messageId: msgRef.id,
        });

        const parsedInput = IntakeInputSchema.safeParse({
          sourceChannel: parsedEmail.attachmentFilename ? "pdf_text" : "email",
          playbook,
          subject: parsedEmail.subject,
          senderHint: parsedEmail.senderHint,
          rawText:
            parsedEmail.rawText.length >= 10
              ? parsedEmail.rawText
              : `${parsedEmail.subject} - ${parsedEmail.rawText}`.padEnd(12, "."),
        });

        if (!parsedInput.success) {
          errors.push(`Message ${msgRef.id}: invalid payload`);
          continue;
        }

        const { extracted } = await extractWithAiOrFallback(parsedInput.data);
        const verified = verifyExtraction(parsedInput.data, extracted);

        const { runId, deduplicated } = await saveVerifiedIntakeRun(dbClient, {
          workspaceId,
          ownerUserId,
          input: parsedInput.data,
          verified,
          sourceFilename: parsedEmail.attachmentFilename,
          gmailMessageId: parsedEmail.gmailMessageId,
          gmailThreadId: parsedEmail.gmailThreadId,
        });

        let syncState = "PENDING";
        if (autoSync) {
          const { outcome } = await syncIntakeRun(dbClient, runId);
          syncState = outcome.syncState;
        }

        if (!deduplicated) {
          importedRuns.push({
            runId,
            subject: parsedEmail.subject,
            status: verified.overallStatus,
            syncState,
            attachmentFilename: parsedEmail.attachmentFilename,
            gmailMessageId: parsedEmail.gmailMessageId,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "processing failed";
        if (msg === "SKIP_DRAFT_MESSAGE") {
          continue;
        }
        errors.push(`Message ${msgRef.id}: ${msg}`);
      }
    }

    return NextResponse.json({
      ok: true,
      label: labelName,
      connectedEmail,
      foundInLabel: listed.length,
      imported: importedRuns.length,
      skippedDuplicates,
      remainingUnprocessed: Math.max(
        0,
        listed.length - skippedDuplicates - newMessages.length
      ),
      runs: importedRuns,
      errors,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to scan Gmail inbox";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
