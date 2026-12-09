import { extractDeterministically } from "./extractor";
import { ExtractedFieldsSchema, type ExtractedFields, type IntakeInput } from "./schemas";

export type ExtractionEngine = "gemini_flash" | "deterministic_rules" | "candidate_override";

export type FetchLike = typeof fetch;

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key.includes("YOUR_GEMINI_")) return null;
  return key;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

const GEMINI_SYSTEM_PROMPT = [
  "You extract structured B2B operations intake fields from raw client emails, forms, or PDF quote text.",
  "Return ONLY valid JSON matching this exact object shape:",
  '{"senderName": string|null, "senderEmail": string|null, "companyName": string|null, "requestType": "quote_request"|"service_inquiry"|"scheduling"|"billing_invoice"|"status_update"|"other", "budgetAmount": string|null, "deadlineDate": string|null, "summary": string}',
  "STRICT GROUNDING RULES:",
  "- Copy budgetAmount and deadlineDate verbatim from the source text. Never estimate, convert, or invent numbers or dates.",
  "- If a field is not explicitly present in the source text, return null.",
  "- For deadlineDate, use the target/requested deadline date (not the email/document header Date unless no deadline exists).",
  "- Never claim something is approved or confirmed if the source says pending, draft, under review, or subject to approval.",
  "- Keep summary factual and under 180 characters.",
].join("\n");

/**
 * Extracts structured fields using Gemini 2.5 Flash when GEMINI_API_KEY is set,
 * always validating the output with Zod and falling back safely to deterministic rules.
 * Every output still passes through verifyExtraction() before any external sync.
 */
export async function extractWithAiOrFallback(
  input: IntakeInput,
  options?: {
    apiKey?: string | null;
    fetchImpl?: FetchLike;
    model?: string;
    timeoutMs?: number;
  }
): Promise<{
  extracted: ExtractedFields;
  engine: ExtractionEngine;
  fallbackReason?: string;
}> {
  const apiKey = options?.apiKey !== undefined ? options.apiKey : getGeminiApiKey();
  if (!apiKey) {
    return {
      extracted: extractDeterministically(input),
      engine: "deterministic_rules",
    };
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const model = options?.model ?? "gemini-2.5-flash";
  const timeoutMs = options?.timeoutMs ?? 8000;

  const userPrompt = [
    `Source channel: ${input.sourceChannel}`,
    `Subject: ${input.subject || "(none)"}`,
    `Sender hint: ${input.senderHint || "(none)"}`,
    "--- RAW SOURCE TEXT ---",
    input.rawText,
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: GEMINI_SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawJsonText = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawJsonText) {
      throw new Error("Empty Gemini response");
    }

    const cleaned = rawJsonText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = ExtractedFieldsSchema.safeParse(JSON.parse(cleaned));
    if (!parsed.success) {
      throw new Error("Gemini JSON failed Zod schema validation");
    }

    return {
      extracted: parsed.data,
      engine: "gemini_flash",
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Gemini extraction failed";
    return {
      extracted: extractDeterministically(input),
      engine: "deterministic_rules",
      fallbackReason: reason,
    };
  } finally {
    clearTimeout(timer);
  }
}
