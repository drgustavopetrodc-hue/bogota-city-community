import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Bogota City Community | Portal Ciudadano & Economia",
  description: "Servidor Oficial de Rol en ER:LC",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (rn    <html lang="es" className={inter.variable + " " + mono.variable}>
      rn        {children}
      rn    rn  );
}