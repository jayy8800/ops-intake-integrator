import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Ops Intake Integrator | Verified AI Intake into Sheets & Gmail Drafts",
  description:
    "Deterministic verification gate connecting live Gmail inboxes, PDF quotes, and webhooks to Google Sheets and threaded Gmail Drafts with zero blind trust.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased bg-[#FAFAFB] text-slate-950 selection:bg-slate-900 selection:text-white">
        {children}
      </body>
    </html>
  );
}
