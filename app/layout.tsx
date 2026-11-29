import type { Metadata, Viewport } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", weight: ["400", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "Codeword",
  description: "A party word game for two teams. Join with a 4-letter room code.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#121527" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={outfit.variable}>
      <body>{children}</body>
    </html>
  );
}
