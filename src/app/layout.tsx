import type { Metadata, Viewport } from "next";
import { Chonburi, Sarabun } from "next/font/google";
import "./globals.css";

const display = Chonburi({ variable: "--font-display", subsets: ["thai", "latin"], weight: "400" });
const body = Sarabun({ variable: "--font-body", subsets: ["thai", "latin"], weight: ["400", "600"] });

export const metadata: Metadata = {
  title: "ไม้กายสิทธิ์",
  description: "ใช้มือถือแทนไม้กายสิทธิ์ วาดแสงบนจอคอม",
};

export const viewport: Viewport = {
  themeColor: "#14100b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
