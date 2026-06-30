import type { Metadata } from "next";
import "./globals.css";
import { ApiSettingsButton } from "@/components/api-settings-button";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = {
  title: "Meeting Transcribe",
  description: "Transcribe, edit, summarize, and export meeting audio."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <div className="app-shell min-h-screen">
            <header className="sticky top-0 z-40 border-b border-white/40 bg-background/55 backdrop-blur-2xl dark:border-white/10">
              <div className="container flex h-14 items-center justify-between">
                <a href="/" className="flex items-center gap-2 text-sm font-semibold">
                  <span className="size-2 rounded-full bg-primary shadow-[0_0_18px_hsl(var(--primary)/0.65)]" />
                  <span>Transcribe: A Grossmann Center Project for ICRANet Meetings</span>
                </a>
                <div className="flex items-center gap-1">
                  <ApiSettingsButton />
                  <ThemeToggle />
                </div>
              </div>
            </header>
            {children}
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
