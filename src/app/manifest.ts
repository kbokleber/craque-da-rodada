import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Craque da Rodada",
    short_name: "Craque",
    description: "O fantasy de futebol da nossa turma",
    start_url: "/",
    display: "standalone",
    background_color: "#0b1f17",
    theme_color: "#0b1f17",
    lang: "pt-BR",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
