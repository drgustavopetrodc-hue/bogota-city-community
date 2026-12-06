"use client";

import { useEffect, useState } from "react";
import { panelFetch } from "@/lib/panelApi";
import type { PanelAccess } from "@/lib/types";

/** Pregunta al servidor a qué paneles tiene acceso el usuario (según sus roles de Discord). */
export function usePanelAccess(authenticated: boolean) {
  const [access, setAccess] = useState<PanelAccess | null>(null);

  useEffect(() => {
    if (!authenticated) {
      setAccess(null);
      return;
    }
    let active = true;
    panelFetch<{ access: PanelAccess }>("/api/panel/access")
      .then((data) => active && setAccess(data.access))
      .catch(() => active && setAccess(null));
    return () => {
      active = false;
    };
  }, [authenticated]);

  const hasAny = !!access && Object.values(access).some(Boolean);
  return { access, hasAny };
}
