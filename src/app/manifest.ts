import type { MetadataRoute } from "next";

const basePath =
  process.env.BASE_PATH !== undefined
    ? process.env.BASE_PATH
    : process.env.NODE_ENV === "production"
      ? "/sanayipro"
      : "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: `${basePath}/`,
    name: "SanayiPro",
    short_name: "SanayiPro",
    description:
      "Oto servisler için müşteri, araç, iş emri, stok, randevu ve finans yönetim platformu.",
    start_url: `${basePath}/app/`,
    scope: `${basePath}/`,
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait-primary",
    lang: "tr",
    dir: "ltr",
    background_color: "#1D4ED8",
    theme_color: "#1D4ED8",
    categories: ["business", "productivity", "utilities"],
    icons: [
      {
        src: `${basePath}/icons/icon-192.png`,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `${basePath}/icons/icon-512.png`,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `${basePath}/icons/icon-maskable-512.png`,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
