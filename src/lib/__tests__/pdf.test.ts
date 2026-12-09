import { describe, expect, it } from "vitest";
import {
  extractPdfIntakeText,
  MAX_PDF_BYTES,
  MAX_PDF_TEXT_CHARS,
  PdfExtractionError,
} from "../pdf";

describe("Ops Intake Integrator - Milestone 3 PDF Extraction", () => {
  it("rejects empty files with 400", async () => {
    await expect(
      extractPdfIntakeText({ bytes: new Uint8Array(0), fileName: "empty.pdf" })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects PDFs larger than 5 MB with 413", async () => {
    const oversized = new Uint8Array(MAX_PDF_BYTES + 1);
    await expect(
      extractPdfIntakeText({ bytes: oversized, fileName: "huge.pdf", mimeType: "application/pdf" })
    ).rejects.toMatchObject({ statusCode: 413 });
  });

  it("rejects non-PDF files with 400", async () => {
    await expect(
      extractPdfIntakeText({
        bytes: new Uint8Array([1, 2, 3]),
        fileName: "notes.txt",
        mimeType: "text/plain",
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects scanned or empty-text PDFs with 422", async () => {
    await expect(
      extractPdfIntakeText(
        { bytes: new Uint8Array([37, 80, 68, 70]), fileName: "scan.pdf", mimeType: "application/pdf" },
        async () => ({ totalPages: 1, text: "   \n  " })
      )
    ).rejects.toBeInstanceOf(PdfExtractionError);

    await expect(
      extractPdfIntakeText(
        { bytes: new Uint8Array([37, 80, 68, 70]), fileName: "scan.pdf", mimeType: "application/pdf" },
        async () => ({ totalPages: 1, text: "   \n  " })
      )
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it("extracts text and truncates above 25,000 characters", async () => {
    const longText = "A".repeat(MAX_PDF_TEXT_CHARS + 500);
    const res = await extractPdfIntakeText(
      { bytes: new Uint8Array([37, 80, 68, 70]), fileName: "rfq.pdf", mimeType: "application/pdf" },
      async () => ({ totalPages: 3, text: longText })
    );
    expect(res.totalPages).toBe(3);
    expect(res.truncated).toBe(true);
    expect(res.text).toHaveLength(MAX_PDF_TEXT_CHARS);
  });
});
