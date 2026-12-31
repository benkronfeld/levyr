import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Levyr",
    short_name: "Levyr",
    background_color: "#121212",
    theme_color: "#121212",
    icons: [
      { src: "/levyr-app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/levyr-app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
