"use client";

import type { ChangeEvent } from "react";
import { useState } from "react";
import { SettingsIcon } from "../icons";
import { SectionHeading } from "../ui";

export const DEFAULT_DESKTOP_WALLPAPER = "/images/desktop-default.png";

const MAX_WALLPAPER_SIZE = 3 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

export default function DesktopSettingsSection({
  wallpaper,
  butterfliesEnabled,
  onWallpaperChange,
  onButterfliesChange,
  onResetWallpaper,
}: {
  wallpaper: string;
  butterfliesEnabled: boolean;
  onWallpaperChange: (wallpaper: string) => void;
  onButterfliesChange: (enabled: boolean) => void;
  onResetWallpaper: () => void;
}) {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const chooseWallpaper = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setError("");
    setNotice("");

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setError("Elige una imagen PNG, JPG o WebP.");
      return;
    }
    if (file.size > MAX_WALLPAPER_SIZE) {
      setError("La imagen debe pesar 3 MB o menos.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setError("No se pudo leer la imagen seleccionada.");
        return;
      }
      onWallpaperChange(reader.result);
      setNotice("Fondo actualizado en este navegador.");
    };
    reader.onerror = () => setError("No se pudo leer la imagen seleccionada.");
    reader.readAsDataURL(file);
  };

  return (
    <div className="stagger space-y-6">
      <SectionHeading
        eyebrow="Escritorio · preferencias"
        title="Configuración"
        description="Personaliza el fondo y los efectos visuales de tu escritorio."
      />

      <section className="glass space-y-5 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-blue-300/20 bg-blue-400/10 text-xl text-blue-200">
            <SettingsIcon />
          </span>
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Fondo del escritorio</h2>
            <p className="mt-1 text-sm text-slate-400">
              El fondo se guarda en este navegador y no se comparte con otros dispositivos.
            </p>
          </div>
        </div>

        <div
          aria-label="Vista previa del fondo"
          className="h-40 overflow-hidden rounded-xl border border-white/10 bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(rgba(2, 8, 20, .12), rgba(2, 8, 20, .32)), url("${wallpaper}")`,
          }}
        />

        <div className="flex flex-wrap gap-3">
          <label className="btn-primary cursor-pointer">
            Elegir imagen
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={chooseWallpaper}
              className="sr-only"
            />
          </label>
          <button type="button" onClick={() => { onResetWallpaper(); setNotice("Fondo predeterminado restaurado."); }} className="btn-ghost">
            Restaurar fondo predeterminado
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-200">{notice}</p>}
      </section>

      <section className="glass flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">Mariposas amarillas</h2>
          <p className="mt-1 text-sm text-slate-400">Activa o desactiva la animación del escritorio.</p>
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
          <input
            type="checkbox"
            checked={butterfliesEnabled}
            onChange={(event) => onButterfliesChange(event.target.checked)}
            className="h-5 w-5 accent-yellow-400"
          />
          <span className="text-sm font-semibold text-white">
            {butterfliesEnabled ? "Activadas" : "Desactivadas"}
          </span>
        </label>
      </section>
    </div>
  );
}
