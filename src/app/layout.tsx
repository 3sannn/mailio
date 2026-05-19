import type { Metadata } from "next";
import { DM_Sans, DM_Mono } from "next/font/google";
import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
  weight: ["300", "400", "500", "600"],
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
  weight: ["300", "400", "500"],
});

export const metadata: Metadata = {
  title: "Mailio — AI Email Intelligence & Outreach Qualification",
  description:
    "Instantly qualify leads, validate emails, and discover who's behind every address. The intelligence layer for modern outreach teams.",
  openGraph: {
    title: "Mailio — AI Email Intelligence",
    description: "Instantly qualify leads and discover the human behind any email.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${dmSans.variable} ${dmMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <TooltipProvider>
          {children}
          <Toaster
            position="bottom-right"
            toastOptions={{
              style: {
                background: "#FFFFFF",
                color: "#1C1917",
                border: "1px solid #E7E5E0",
                boxShadow: "0 4px 12px rgba(28,25,23,0.08)",
                fontFamily: "var(--font-body)",
                fontSize: "0.875rem",
              },
            }}
          />
        </TooltipProvider>
      </body>
    </html>
  );
}
