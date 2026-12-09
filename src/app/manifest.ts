import type { MetadataRoute } from "next";
import { getMessages } from "@/lib/i18n";

// Lets the app be added to the iPhone home screen and open full-screen.
export default function manifest(): MetadataRoute.Manifest {
  const t = getMessages();
  return {
    name: t.app.name,
    short_name: t.app.name,
    description: t.app.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#f9fafb",
    theme_color: "#16a37a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
