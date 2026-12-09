import { NextResponse } from "next/server";
import { extractWithAiOrFallback } from "@/lib/ai-extractor";
import { extractPdfIntakeText, PdfExtractionError } from "@/lib/pdf";
import { ensureDefaultWorkspace, saveVerifiedIntakeRun } from "@/lib/persistence";
import { IntakeInputSchema } from "@/lib/schemas";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { verifyExtraction } from "@/lib/verifier";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please attach a PDF file under 'file'." }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const extractedPdf = await extractPdfIntakeText({
      bytes,
      fileName: file.name,
      mimeType: file.type,
    });

    const subjectField = formData.get("subject");
    const senderHintField = formData.get("senderHint");
    const defaultSubject = file.name.replace(/\.pdf$/i, "").trim() || "PDF Intake";

    const parsedInput = IntakeInputSchema.safeParse({
      sourceChannel: "pdf_text",
      subject:
        typeof subjectField === "string" && subjectField.trim()
          ? subjectField.trim()
          : defaultSubject,
      senderHint: typeof senderHintField === "string" ? senderHintField.trim() : "",
      rawText: extractedPdf.text,
    });

    if (!parsedInput.success) {
      return NextResponse.json(
        {
          error: "Invalid PDF intake payload",
          issues: parsedInput.error.issues,
        },
        { status: 400 }
      );
    }

    const { extracted, engine: extractionEngine } = await extractWithAiOrFallback(parsedInput.data);
    const verified = verifyExtraction(parsedInput.data, extracted);

    if (!isSupabaseConfigured()) {
      return NextResponse.json({
        result: verified,
        extractionEngine,
        saved: false,
        deduplicated: false,
        runId: null,
        sourceFilename: file.name,
        totalPages: extractedPdf.totalPages,
        truncated: extractedPdf.truncated,
      });
    }

    const { supabase, userId, email } = await getAuthenticatedUser();
    if (!supabase || !userId) {
      return NextResponse.json(
        { error: "Sign in required to save PDF intake runs to your locked workspace." },
        { status: 401 }
      );
    }

    const workspace = await ensureDefaultWorkspace(supabase, userId, email);
    const { runId, deduplicated } = await saveVerifiedIntakeRun(supabase, {
      workspaceId: workspace.id,
      ownerUserId: userId,
      input: parsedInput.data,
      verified,
      sourceFilename: file.name,
    });

    return NextResponse.json({
      result: verified,
      extractionEngine,
      saved: true,
      deduplicated,
      runId,
      workspaceId: workspace.id,
      sourceFilename: file.name,
      totalPages: extractedPdf.totalPages,
      truncated: extractedPdf.truncated,
    });
  } catch (err) {
    if (err instanceof PdfExtractionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    const message = err instanceof Error ? err.message : "Failed to process PDF intake";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
