import { NextResponse } from "next/server";
import { extractWithAiOrFallback, type ExtractionEngine } from "@/lib/ai-extractor";
import {
  ensureDefaultWorkspace,
  listWorkspaceRuns,
  saveVerifiedIntakeRun,
} from "@/lib/persistence";
import { ExtractedFieldsSchema, IntakeInputSchema } from "@/lib/schemas";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { verifyExtraction } from "@/lib/verifier";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      workspace: null,
      runs: [],
    });
  }

  try {
    const { supabase, userId, email } = await getAuthenticatedUser();
    if (!supabase || !userId) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }

    const workspace = await ensureDefaultWorkspace(supabase, userId, email);
    const runs = await listWorkspaceRuns(supabase, workspace.id);

    return NextResponse.json({
      configured: true,
      workspace,
      runs,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load saved runs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.json();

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

    // Optional override allows testing an external LLM's extracted output against our deterministic verifier
    let extracted;
    let extractionEngine: ExtractionEngine = "deterministic_rules";
    if (
      rawBody &&
      typeof rawBody === "object" &&
      "candidateExtraction" in rawBody &&
      rawBody.candidateExtraction
    ) {
      const parsedCandidate = ExtractedFieldsSchema.safeParse(rawBody.candidateExtraction);
      if (!parsedCandidate.success) {
        return NextResponse.json(
          {
            error: "Invalid candidateExtraction payload",
            issues: parsedCandidate.error.issues,
          },
          { status: 400 }
        );
      }
      extracted = parsedCandidate.data;
      extractionEngine = "candidate_override";
    } else {
      const outcome = await extractWithAiOrFallback(parsedInput.data);
      extracted = outcome.extracted;
      extractionEngine = outcome.engine;
    }

    const verified = verifyExtraction(parsedInput.data, extracted);

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        {
          result: verified,
          extractionEngine,
          saved: false,
          deduplicated: false,
          runId: null,
        },
        { status: 200 }
      );
    }

    const { supabase, userId, email } = await getAuthenticatedUser();
    if (!supabase || !userId) {
      return NextResponse.json(
        { error: "Sign in required to save intake runs to your locked workspace." },
        { status: 401 }
      );
    }

    const workspace = await ensureDefaultWorkspace(supabase, userId, email);
    const { runId, deduplicated } = await saveVerifiedIntakeRun(supabase, {
      workspaceId: workspace.id,
      ownerUserId: userId,
      input: parsedInput.data,
      verified,
    });

    return NextResponse.json(
      {
        result: verified,
        extractionEngine,
        saved: true,
        deduplicated,
        runId,
        workspaceId: workspace.id,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process intake";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
