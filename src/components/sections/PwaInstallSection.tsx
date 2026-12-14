"use client";

import { useEffect, useState } from "react";
import { ButterflyLogo } from "../icons";
import { usePwaInstall } from "../PwaProvider";

type Platform = "android" | "ios" | "other";

const DISMISSED_KEY = "bogota-rp-install-help-dismissed";

export default function PwaInstallSection() {
  const { installPrompt, clearInstallPrompt } = usePwaInstall();
  const [platform, setPlatform] = useState<Platform>("other");
  const [installed, setInstalled] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const userAgent = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setPlatform(isIos ? "ios" : /Android/i.test(userAgent) ? "android" : "other");

    const standalone = window.matchMedia("(display-mode: standalone)");
    const updateInstalled = () => {
      const safariStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
      setInstalled(standalone.matches || safariStandalone);
    };
    updateInstalled();
    standalone.addEventListener("change", updateInstalled);
    window.addEventListener("appinstalled", updateInstalled);
    try {
      if (localStorage.getItem(DISMISSED_KEY) === "true") setExpanded(false);
    } catch (storageError) {
      console.error("No se pudo leer la preferencia de instalación:", storageError);
    }
    return () => {
      standalone.removeEventListener("change", updateInstalled);
      window.removeEventListener("appinstalled", updateInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) return;
    setError("");
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      clearInstallPrompt();
      if (choice.outcome === "accepted") setInstalled(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo iniciar la instalación.");
    }
  };

  const dismiss = () => {
    setExpanded(false);
    try {
      localStorage.setItem(DISMISSED_KEY, "true");
    } catch (storageError) {
      console.error("No se pudo guardar la preferencia de instalación:", storageError);
    }
  };

  const reopen = () => {
    setExpanded(true);
    try {
      localStorage.removeItem(DISMISSED_KEY);
    } catch (storageError) {
      console.error("No se pudo actualizar la preferencia de instalación:", storageError);
    }
  };

  return (
    <section className="glass space-y-4 p-5 sm:p-6" aria-labelledby="pwa-install-title">
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-amber-300/20 bg-[#0b2b52] text-3xl">
          <ButterflyLogo />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="pwa-install-title" className="font-display text-lg font-semibold text-white">BOGOTÁ RP</h2>
          <p className="mt-1 text-sm text-slate-400">Instala el portal en tu dispositivo para abrirlo como una aplicación.</p>
        </div>
        {expanded && (
          <button type="button" onClick={dismiss} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Ocultar instrucciones de instalación">
            Cerrar
          </button>
        )}
      </div>

      {!expanded ? (
        <button type="button" onClick={reopen} className="btn-ghost !py-2">Mostrar opciones de instalación</button>
      ) : installed ? (
        <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-100">
          BOGOTÁ RP ya está instalada en este dispositivo.
        </p>
      ) : (
        <div className="space-y-3">
          {installPrompt && (
            <button type="button" onClick={() => void install()} className="btn-primary">
              Instalar BOGOTÁ RP
            </button>
          )}

          <details open={platform === "android"} className="rounded-xl border border-white/10 bg-white/[.03] p-3">
            <summary className="cursor-pointer text-sm font-semibold text-white">Instalación en Android</summary>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate-300">
              <li>Abre este sitio en Google Chrome.</li>
              <li>Pulsa «Instalar BOGOTÁ RP» si aparece el botón; si no, abre el menú ⋮ de Chrome.</li>
              <li>Elige «Instalar aplicación» o «Añadir a pantalla de inicio» y confirma.</li>
              <li>Abre BOGOTÁ RP desde el icono de la pantalla de inicio.</li>
            </ol>
          </details>

          <details open={platform === "ios"} className="rounded-xl border border-white/10 bg-white/[.03] p-3">
            <summary className="cursor-pointer text-sm font-semibold text-white">Instalación en iPhone</summary>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-slate-300">
              <li>Abre BOGOTÁ RP en Safari.</li>
              <li>Pulsa el botón «Compartir».</li>
              <li>Selecciona «Añadir a pantalla de inicio».</li>
              <li>Confirma «Añadir».</li>
              <li>Abre la aplicación desde el icono en la pantalla de inicio.</li>
            </ol>
            <p className="mt-2 text-xs text-slate-400">Web Push en iPhone requiere una versión compatible de iOS, la instalación en pantalla de inicio y permiso para notificaciones.</p>
          </details>

          {platform === "other" && !installPrompt && (
            <p className="text-xs text-slate-400">En un navegador compatible, busca «Instalar aplicación» o «Añadir a pantalla de inicio» en el menú del navegador.</p>
          )}
          {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
        </div>
      )}
    </section>
  );
}
