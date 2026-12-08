import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ops Intake Integrator",
  description: "Verified AI intake pipeline connecting emails and PDFs to existing business systems.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, background: "#F2F4F7" }}>
        {children}
      </body>
    </html>
  );
}
