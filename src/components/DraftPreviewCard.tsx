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
 * so talent managers immediately see what needs human judgment before sending.
 */
function renderHighlightedBody(body: string) {
  const parts = body.split(/(\[[A-Z0-9\s/]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[[A-Z0-9\s/]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="inline-block bg-amber-500/15 text-amber-300 border border-amber-400/30 font-mono text-[11px] font-medium px-1.5 py-0.5 rounded mx-0.5 align-baseline"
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
    <div className="rounded-xl border border-white/[0.10] bg-[#101319] overflow-hidden">
      {/* Header */}
      <div className="bg-white/[0.03] border-b border-white/[0.07] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <svg
            className="w-3.5 h-3.5 text-emerald-400 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
          >
            <rect x="2" y="4" width="20" height="16" rx="2.5" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" strokeLinecap="round" />
          </svg>
          <span className="font-semibold text-zinc-100">Staged Gmail Draft</span>
          <span className="text-[11px] text-zinc-500 hidden sm:inline">Never auto-sent</span>
          {threaded && (
            <span className="text-[10px] font-mono text-zinc-400 bg-white/[0.05] border border-white/[0.08] px-1.5 py-0.5 rounded">
              Threaded
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {gmailDraftId ? (
            <a
              href="https://mail.google.com/mail/u/0/#drafts"
              target="_blank"
              rel="noreferrer"
              className="obsidian-btn-metallic inline-flex items-center gap-1 text-[11px] font-medium text-zinc-100 px-2.5 py-1 rounded-md transition"
            >
              Open in Gmail Drafts
              <svg
                className="w-3 h-3 text-zinc-300"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M7 17 17 7M7 7h10v10" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          ) : (
            <span className="text-[10px] font-mono font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded">
              Draft Only
            </span>
          )}
        </div>
      </div>

      {/* Metadata */}
      <div className="divide-y divide-white/[0.06] text-xs border-b border-white/[0.07]">
        <div className="px-4 py-2 flex items-center gap-3">
          <span className="text-zinc-500 w-14 shrink-0">To</span>
          {to ? (
            <span className="text-zinc-200 font-mono text-[12px] break-all">{to}</span>
          ) : (
            <span className="text-red-300 bg-red-500/10 border border-red-500/25 text-[11px] font-medium px-2 py-0.5 rounded">
              Left blank (verify recipient email first)
            </span>
          )}
        </div>
        <div className="px-4 py-2 flex items-center gap-3">
          <span className="text-zinc-500 w-14 shrink-0">Subject</span>
          <span className="text-zinc-200 font-medium truncate">{subject}</span>
        </div>
      </div>

      {/* Body */}
      <div className="px-4 py-3.5 text-[13px] leading-relaxed text-zinc-300 whitespace-pre-wrap">
        {renderHighlightedBody(body)}
      </div>
    </div>
  );
}
