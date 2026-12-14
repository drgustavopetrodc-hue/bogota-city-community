"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type PwaContextValue = {
  installPrompt: InstallPromptEvent | null;
  clearInstallPrompt: () => void;
};

const PwaContext = createContext<PwaContextValue | null>(null);

export function usePwaInstall() {
  const context = useContext(PwaContext);
  if (!context) throw new Error("usePwaInstall debe usarse dentro de PwaProvider.");
  return context;
}

export default function PwaProvider({ children }: { children: ReactNode }) {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    let active = true;
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onAppInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    if ("serviceWorker" in navigator) {
      void (async () => {
        try {
          const registration = await navigator.serviceWorker.register("/sw.js", {
            scope: "/",
            updateViaCache: "none",
          });
          if (active) await registration.update();
        } catch (error) {
          console.error("No se pudo registrar o actualizar el Service Worker:", error);
        }
      })();
    }

    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const clearInstallPrompt = useCallback(() => setInstallPrompt(null), []);

  return (
    <PwaContext.Provider value={{ installPrompt, clearInstallPrompt }}>
      {children}
    </PwaContext.Provider>
  );
}
