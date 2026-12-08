import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { SwRegister } from "@/components/pwa/sw-register";

const basePath =
  process.env.BASE_PATH !== undefined
    ? process.env.BASE_PATH
    : process.env.NODE_ENV === "production"
      ? "/sanayipro"
      : "";

export const metadata: Metadata = {
  title: "SanayiPro | Oto Servis Yönetim Sistemi",
  description:
    "Oto servisler için müşteri, araç, iş emri, stok, randevu ve işletme takibini tek çalışma alanında birleştiren modern servis yönetim platformu.",
  applicationName: "SanayiPro",
  appleWebApp: {
    capable: true,
    title: "SanayiPro",
    statusBarStyle: "default",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: `${basePath}/icons/icon-192.png`, sizes: "192x192", type: "image/png" },
      { url: `${basePath}/icons/icon-512.png`, sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: `${basePath}/icons/apple-touch-icon.png`, sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    title: "SanayiPro | Oto Servis Yönetim Sistemi",
    description:
      "Servise giren her araç için net bir sonraki adım. Kabulden teslimata servisinizin günlük çalışma alanı.",
    locale: "tr_TR",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#1D4ED8",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr" data-scroll-behavior="smooth">
      <body>
        {children}
        <SwRegister basePath={basePath} />
      </body>
    </html>
  );
}
