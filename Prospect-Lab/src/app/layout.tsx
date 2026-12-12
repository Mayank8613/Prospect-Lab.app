import type { Metadata } from "next";
import { Manrope, Oswald, JetBrains_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-sans",
  subsets: ["latin"],
});

const oswald = Oswald({
  variable: "--font-display",
  subsets: ["latin"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Prospect Lab — NCAA → NBA Forecasting",
  description:
    "Prospect Lab projects early NBA production from college stats for scouts and fans, using NCAA→NBA transitions and current-season data.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${manrope.variable} ${oswald.variable} ${jetbrains.variable} font-sans antialiased`}
      >
        <SiteHeader />
        <main>{children}</main>
        <Analytics />
      </body>
    </html>
  );
}
