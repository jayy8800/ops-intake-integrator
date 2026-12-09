import { extractText } from "unpdf";

export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_PDF_TEXT_CHARS = 10;
export const MAX_PDF_TEXT_CHARS = 25_000;

export class PdfExtractionError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "PdfExtractionError";
    this.statusCode = statusCode;
  }
}

export type PdfTextExtractor = (data: Uint8Array) => Promise<{ totalPages: number; text: string }>;

const defaultExtractor: PdfTextExtractor = async (data) => {
  const res = await extractText(data, { mergePages: true });
  return {
    totalPages: res.totalPages,
    text: res.text,
  };
};

export async function extractPdfIntakeText(
  params: {
    bytes: Uint8Array;
    fileName?: string;
    mimeType?: string;
  },
  extractor: PdfTextExtractor = defaultExtractor
): Promise<{ text: string; totalPages: number; truncated: boolean }> {
  const { bytes, fileName = "document.pdf", mimeType } = params;

  if (bytes.byteLength === 0) {
    throw new PdfExtractionError("Uploaded PDF file is empty.", 400);
  }
  if (bytes.byteLength > MAX_PDF_BYTES) {
    throw new PdfExtractionError("PDF exceeds the 5 MB upload limit.", 413);
  }

  const lowerName = fileName.toLowerCase();
  if (mimeType && mimeType !== "application/pdf" && !lowerName.endsWith(".pdf")) {
    throw new PdfExtractionError("Only .pdf files are supported.", 400);
  }

  let extracted: { totalPages: number; text: string };
  try {
    extracted = await extractor(bytes);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid PDF";
    throw new PdfExtractionError(`Could not parse PDF: ${msg}`, 422);
  }

  const normalized = extracted.text.replace(/\r\n/g, "\n").trim();
  if (normalized.length < MIN_PDF_TEXT_CHARS) {
    throw new PdfExtractionError(
      "PDF appears to be empty or scanned (no extractable text found).",
      422
    );
  }

  if (normalized.length > MAX_PDF_TEXT_CHARS) {
    return {
      text: normalized.slice(0, MAX_PDF_TEXT_CHARS),
      totalPages: extracted.totalPages,
      truncated: true,
    };
  }

  return {
    text: normalized,
    totalPages: extracted.totalPages,
    truncated: false,
  };
}
