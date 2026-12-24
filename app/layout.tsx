import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SupabaseProvider } from "@/components/supabase-provider";
import { SellerProvider } from "@/lib/context/SellerContext";
import { KioskProvider } from "@/lib/context/KioskContext";
import { LanguageProvider } from "@/lib/context/LanguageContext";
import { ThemeProvider } from "@/lib/context/ThemeContext";
import { Toaster } from "sonner";
import SWRegistrar from "@/components/pwa/SWRegistrar";
import { APP_VERSION } from "@/lib/app-version";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SALGES Mobile - المنظومة الذكية للتوزيع والمبيعات",
  description: "SALGES Mobile — Système intelligent de gestion des ventes et distribution",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: `/icon.svg?v=${APP_VERSION}`, type: "image/svg+xml" },
      { url: `/icon-192.png?v=${APP_VERSION}`, sizes: "192x192", type: "image/png" },
      { url: `/icon-512.png?v=${APP_VERSION}`, sizes: "512x512", type: "image/png" },
    ],
    shortcut: `/favicon.ico?v=${APP_VERSION}`,
    apple: `/apple-touch-icon.png?v=${APP_VERSION}`,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SALGES",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0052ab",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="fr"
      dir="ltr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <SupabaseProvider>
          <ThemeProvider>
            <LanguageProvider>
              <SellerProvider>
                <KioskProvider>
                  <SWRegistrar />
                  <div className="w-full min-h-full flex-1 flex flex-col">
                    {children}
                  </div>
                </KioskProvider>
              </SellerProvider>
            </LanguageProvider>
          </ThemeProvider>
        </SupabaseProvider>
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
