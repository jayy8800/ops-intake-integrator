"use client";

import React from "react";

interface Props {
  to: string | null;
  subject: string;
  body: string;
  threaded?: boolean;
}

/**
 * Highlights [YOUR CHECKED ...] human-review blanks as crisp visual pills
 * so reviewers immediately see what needs a human decision before sending.
 */
function renderHighlightedBody(body: string) {
  const parts = body.split(/(\[[A-Z0-9\s/]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[[A-Z0-9\s/]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="inline-block bg-amber-100 text-amber-900 border border-amber-300/80 font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md mx-0.5 align-baseline"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function DraftPreviewCard({ to, subject, body, threaded }: Props) {
  return (
    <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
      {/* Realistic Draft Window Header */}
      <div className="bg-slate-900 text-white px-3.5 py-2 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-medium">
            <svg className="w-3.5 h-3.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect width="20" height="16" x="2" y="4" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
            </svg>
            Gmail Draft
          </span>
          {threaded && (
            <span className="text-[10px] bg-white/10 text-slate-200 px-1.5 py-0.5 rounded">
              Threaded Reply
            </span>
          )}
        </div>
        <span className="text-[10px] font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-400/25 px-2 py-0.5 rounded-full">
          Draft Only · Never Auto-Sent
        </span>
      </div>

      {/* Email Metadata Rows */}
      <div className="divide-y divide-slate-100 text-xs bg-slate-50/70">
        <div className="px-3.5 py-2 flex items-center gap-2">
          <span className="text-slate-400 w-14 shrink-0 font-medium">To</span>
          {to ? (
            <span className="text-slate-800 font-medium break-all">{to}</span>
          ) : (
            <span className="text-red-700 bg-red-50 border border-red-200 text-[11px] font-medium px-2 py-0.5 rounded-md">
              Omitted (Verify Recipient Email)
            </span>
          )}
        </div>
        <div className="px-3.5 py-2 flex items-center gap-2">
          <span className="text-slate-400 w-14 shrink-0 font-medium">Subject</span>
          <span className="text-slate-800 font-medium truncate">{subject}</span>
        </div>
      </div>

      {/* Draft Body with Highlighted Human Blanks */}
      <div className="px-4 py-3.5 text-[13px] leading-relaxed text-slate-800 whitespace-pre-wrap bg-white">
        {renderHighlightedBody(body)}
      </div>
    </div>
  );
}
