import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist } from "next/font/google";
import { Navegacao } from "@/components/Navegacao";
import { BarraCampeonato } from "@/components/BarraCampeonato";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Craque da Rodada",
  description: "O fantasy de futebol da nossa turma",
  appleWebApp: { capable: true, title: "Craque da Rodada", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0b1f17",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Suspense>
          <BarraCampeonato />
        </Suspense>
        <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-28 pt-6">{children}</main>
        <Suspense>
          <Navegacao />
        </Suspense>
      </body>
    </html>
  );
}
