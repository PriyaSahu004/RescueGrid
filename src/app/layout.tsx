import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RescueGrid | Autonomous Emergency Resource Coordination Simulator",
  description:
    "Multi-agent autonomous emergency resource coordination simulator built with Next.js, TypeScript, Zod, and Google Gemini.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060d1f] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-100">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-cyan-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950 focus:outline-none focus:ring-2 focus:ring-white"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
