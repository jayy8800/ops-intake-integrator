import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ops Intake Integrator",
  description: "Verified AI intake pipeline connecting emails and PDFs to existing business systems.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased bg-[#F5F7FA] text-[#13243B]">{children}</body>
    </html>
  );
}
