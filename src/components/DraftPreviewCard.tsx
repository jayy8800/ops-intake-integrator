"use client";

import React from "react";

interface Props {
  to: string | null;
  subject: string;
  body: string;
  threaded?: boolean;
  gmailDraftId?: string | null;
}

/**
 * Highlights [YOUR ...] human-review blanks as subtle amber chips
 * so reviewers immediately spot what needs a human decision before sending.
 */
function renderHighlightedBody(body: string) {
  const parts = body.split(/(\[[A-Z0-9\s/]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[[A-Z0-9\s/]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="inline-block bg-amber-50 text-amber-900 border border-amber-200 font-mono text-[11px] font-medium px-1.5 py-0.5 rounded mx-0.5 align-baseline"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function DraftPreviewCard({
  to,
  subject,
  body,
  threaded,
  gmailDraftId,
}: Props) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white overflow-hidden">
      {/* Clean Enterprise Draft Header */}
      <div className="bg-zinc-50 border-b border-zinc-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-zinc-900">Reply Draft Ready</span>
          <span className="text-[11px] text-zinc-500">Saved in Gmail only, never auto-sent</span>
          {threaded && (
            <span className="text-[11px] font-medium text-zinc-600 bg-white border border-zinc-200 px-1.5 py-0.5 rounded">
              Threaded reply
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {gmailDraftId ? (
            <a
              href="https://mail.google.com/mail/u/0/#drafts"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-zinc-900 bg-white hover:bg-zinc-100 border border-zinc-300 px-2.5 py-1 rounded-md transition"
            >
              Open in Gmail Drafts
              <svg
                className="w-3 h-3 text-zinc-500"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M7 17 17 7M7 7h10v10" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          ) : (
            <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
              Draft Preview
            </span>
          )}
        </div>
      </div>

      {/* Email Metadata Rows */}
      <div className="divide-y divide-zinc-100 text-xs bg-white border-b border-zinc-200">
        <div className="px-4 py-2 flex items-center gap-3">
          <span className="text-zinc-400 w-14 shrink-0 font-medium">To</span>
          {to ? (
            <span className="text-zinc-900 font-mono text-[12px] break-all">{to}</span>
          ) : (
            <span className="text-red-700 bg-red-50 border border-red-200 text-[11px] font-medium px-2 py-0.5 rounded">
              Left blank (verify recipient email first)
            </span>
          )}
        </div>
        <div className="px-4 py-2 flex items-center gap-3">
          <span className="text-zinc-400 w-14 shrink-0 font-medium">Subject</span>
          <span className="text-zinc-900 font-medium truncate">{subject}</span>
        </div>
      </div>

      {/* Draft Body */}
      <div className="px-4 py-3.5 text-[13px] leading-relaxed text-zinc-800 whitespace-pre-wrap bg-white">
        {renderHighlightedBody(body)}
      </div>
    </div>
  );
}
