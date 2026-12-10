import { NextResponse } from "next/server";
import { extractWithAiOrFallback, type ExtractionEngine } from "@/lib/ai-extractor";
import { checkSlidingWindowLimit, getClientIp } from "@/lib/rate-limit";
import { ExtractedFieldsSchema, IntakeInputSchema } from "@/lib/schemas";
import { verifyExtraction } from "@/lib/verifier";

const PUBLIC_MAX_CHARS = 3_000;
const DEMO_LIMIT_PER_MINUTE = 10;

/**
 * Stateless public sandbox endpoint for the interactive homepage (/).
 * NEVER writes to Supabase Postgres, Google Sheets, or Gmail Drafts.
 * Protected by same-origin check, per-IP rate limiting, and strict payload caps.
 */
export async function POST(request: Request) {
  // Layer 1: Same-origin guard in production so external bots cannot easily hotlink our Gemini key
  if (process.env.NODE_ENV === "production") {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return NextResponse.json({ error: "Cross-origin demo requests are blocked." }, { status: 403 });
        }
      } catch {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
      }
    }
  }

  // Layer 2: Warm-instance per-IP rate limit (10 checks/minute)
  const ip = getClientIp(request);
  const limitRes = checkSlidingWindowLimit({
    key: `demo:${ip}`,
    limit: DEMO_LIMIT_PER_MINUTE,
    windowMs: 60_000,
  });

  if (!limitRes.allowed) {
    return NextResponse.json(
      {
        error: `Demo rate limit reached. Try again in ${limitRes.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limitRes.retryAfterSeconds) },
      }
    );
  }

  try {
    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    if (
      "rawText" in rawBody &&
      typeof rawBody.rawText === "string" &&
      rawBody.rawText.trim().length > PUBLIC_MAX_CHARS
    ) {
      return NextResponse.json(
        { error: `Public demo messages are limited to ${PUBLIC_MAX_CHARS} characters.` },
        { status: 413 }
      );
    }

    const parsedInput = IntakeInputSchema.safeParse(rawBody);
    if (!parsedInput.success) {
      return NextResponse.json(
        {
          error: "Invalid demo intake payload",
          issues: parsedInput.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }

    let extracted;
    let extractionEngine: ExtractionEngine = "deterministic_rules";
    let modelUsed: string | undefined;

    if ("candidateExtraction" in rawBody && rawBody.candidateExtraction) {
      const parsedCandidate = ExtractedFieldsSchema.safeParse(rawBody.candidateExtraction);
      if (!parsedCandidate.success) {
        return NextResponse.json({ error: "Invalid candidateExtraction payload" }, { status: 400 });
      }
      extracted = parsedCandidate.data;
      extractionEngine = "candidate_override";
    } else {
      const outcome = await extractWithAiOrFallback(parsedInput.data);
      extracted = outcome.extracted;
      extractionEngine = outcome.engine;
      modelUsed = outcome.modelUsed;
    }

    const verified = verifyExtraction(parsedInput.data, extracted);

    return NextResponse.json(
      {
        sandbox: true,
        result: verified,
        extractionEngine,
        modelUsed: modelUsed || null,
        remainingRequests: limitRes.remaining,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Demo verification failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
