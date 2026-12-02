import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { MotionProvider, ScrollReset } from "@/components/motion/providers";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], axes: ["opsz", "wdth"], variable: "--font-bricolage", display: "swap" });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Digital Heroes Print — design, proof & print online", template: "%s · Digital Heroes Print" },
  description:
    "Labels & stickers, race numbers, MTB boards, stamps, trophies and laser-cut work. Configure, design, proof and order online with instant pricing.",
};

export const viewport: Viewport = { themeColor: "#f7f8fc", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" data-scroll-behavior="smooth" className={`${bricolage.variable} ${geist.variable} ${geistMono.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <MotionProvider>
          <ScrollReset />
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </MotionProvider>
      </body>
    </html>
  );
}
