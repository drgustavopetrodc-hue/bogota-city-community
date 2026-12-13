"use client";

import { usePathname } from "next/navigation";
import ButterflyBackground from "./ButterflyBackground";

export default function PortalBackground() {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/instituciones/rama-judicial") return null;
  return <ButterflyBackground />;
}
