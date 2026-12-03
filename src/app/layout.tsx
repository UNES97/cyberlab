import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import { SiteHeader } from "@/components/layout/SiteHeader";
import "./globals.css";

const sans = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });
const logo = Space_Grotesk({ subsets: ["latin"], weight: ["700"], variable: "--font-logo-face", display: "swap" });

export const metadata: Metadata = {
  title: { default: "CYBERLAB — Understand the Attack. Master the Defense.", template: "%s · CYBERLAB" },
  description:
    "Explore cybersecurity through immersive 3D simulations. See how attacks happen, experiment with vulnerabilities, and learn how to protect real-world systems.",
  // No favicon: an empty icon stops browsers requesting /favicon.ico.
  icons: { icon: "data:," },
};

export const viewport: Viewport = {
  themeColor: "#f5f4f8",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${logo.variable}`}>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-signal focus:px-3 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <SiteHeader />
        <div id="main">{children}</div>
      </body>
    </html>
  );
}
