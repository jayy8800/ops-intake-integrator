import { NextResponse } from "next/server";
import { extractDeterministically } from "@/lib/extractor";
import { ExtractedFieldsSchema, IntakeInputSchema } from "@/lib/schemas";
import { verifyExtraction } from "@/lib/verifier";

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
    let extracted = extractDeterministically(parsedInput.data);
    if (rawBody && typeof rawBody === "object" && "candidateExtraction" in rawBody && rawBody.candidateExtraction) {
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
    }

    const verified = verifyExtraction(parsedInput.data, extracted);
    return NextResponse.json({ result: verified }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process intake";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
