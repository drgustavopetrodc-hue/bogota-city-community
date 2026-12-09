import type { Ref } from "react";
import {
  formatCardDate,
  formatExpedition,
  formatExpiry,
  formatNuip,
  formatPlace,
} from "@/lib/format";
import type { CitizenCardData } from "@/lib/types";

const CEDULA_BACKGROUND = "/cedula-fondo.webp";
const AVATAR_FALLBACK = "/avatar-placeholder.svg";
const VALUE_FONT = "Roboto, Arial, Helvetica, sans-serif";

const valueStyle = (left: string, top: string, width: string, size = "2.3cqw") => ({
  left,
  top,
  width,
  fontSize: size,
  fontFamily: VALUE_FONT,
  fontWeight: 500,
});

/**
 * Credencial ficticia de roleplay. Las posiciones están calibradas sobre
 * /public/cedula-fondo.webp: no cambies los porcentajes sin comparar con la imagen.
 */
export default function CitizenCard({
  data,
  preview = false,
  cardRef,
}: {
  data: CitizenCardData;
  preview?: boolean;
  cardRef: Ref<HTMLElement>;
}) {
  const avatar = data.robloxUsername
    ? `/api/roblox/avatar?username=${encodeURIComponent(data.robloxUsername)}`
    : AVATAR_FALLBACK;
  const signature = [
    data.nombres.trim().split(/\s+/)[0],
    data.apellidos.trim().split(/\s+/)[0],
  ].filter(Boolean).join(" ");

  return (
    <article
      ref={cardRef}
      aria-label="Credencial ficticia de roleplay"
      className="relative mx-auto w-full overflow-hidden rounded-[2%] shadow-2xl ring-1 ring-white/10"
      style={{
        aspectRatio: "1536 / 935",
        containerType: "inline-size",
        backgroundImage: `url("${CEDULA_BACKGROUND}")`,
        backgroundSize: "100% 100%",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      {/* NUIP: una sola línea, justo bajo el título */}
      <p
        className="absolute whitespace-nowrap text-black"
        style={{ left: "68.8%", top: "12.1%", fontFamily: VALUE_FONT }}
      >
        <span style={{ fontSize: "2cqw", fontWeight: 400 }}>NUIP </span>
        <span style={{ fontSize: "2.4cqw", fontWeight: 700 }}>{formatNuip(data.nuip)}</span>
      </p>

      {/* Foto principal con fondo gris de estudio */}
      <div
        className="absolute overflow-hidden"
        style={{
          left: "4.15%",
          top: "15.8%",
          width: "33.7%",
          height: "63.0%",
          borderRadius: "4.5%",
          background: "radial-gradient(circle at 50% 35%, #ececec 0%, #cdcdcd 100%)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar}
          alt={data.robloxUsername ? `Avatar Roblox de ${data.robloxUsername}` : "Avatar Roblox"}
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = AVATAR_FALLBACK;
          }}
          className="h-full w-full object-cover"
        />
      </div>

      {/* Apellidos */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "17.7%", "46%")}>
        {data.apellidos || "—"}
      </p>

      {/* Nombres */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "30.7%", "46%")}>
        {data.nombres || "—"}
      </p>

      {/* Nacionalidad / Estatura / Sexo */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "43.8%", "17%")}>
        COL
      </p>
      <p className="absolute truncate text-black" style={valueStyle("57.9%", "43.8%", "9%")}>
        {data.estatura ? data.estatura.replace(",", ".") : "—"}
      </p>
      <p className="absolute truncate uppercase text-black" style={valueStyle("68.9%", "43.8%", "6%")}>
        {data.sexo || "—"}
      </p>

      {/* Fecha de nacimiento */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "51.9%", "17%")}>
        {formatCardDate(data.fechaNacimiento)}
      </p>

      {/* G.S. (la etiqueta no viene en el fondo, se dibuja aquí) */}
      <p
        className="absolute whitespace-nowrap"
        style={{
          left: "57.9%",
          top: "48.8%",
          fontSize: "1.75cqw",
          color: "#2a4a9f",
          fontFamily: '"Roboto Condensed", "Arial Narrow", Arial, sans-serif',
          fontStretch: "condensed",
        }}
      >
        G.S.
      </p>
      <p className="absolute truncate uppercase text-black" style={valueStyle("57.9%", "51.9%", "9%")}>
        {data.rh || "—"}
      </p>

      {/* Lugar de nacimiento */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "62.4%", "50%")}>
        {formatPlace(data.lugarNacimiento)}
      </p>

      {/* Fecha y lugar de expedición */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "73.9%", "46%")}>
        {formatExpedition(data.createdAt ?? data.expedicion)}
      </p>

      {/* Fecha de expiración */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "86.1%", "34%")}>
        {formatExpiry(data.createdAt ?? data.expedicion, data.fechaExpiracion)}
      </p>

      {/* Foto pequeña: marca de seguridad desvanecida en gris */}
      <div
        className="absolute overflow-hidden"
        style={{
          left: "87.3%",
          top: "38.7%",
          width: "6.7%",
          height: "14.5%",
          borderRadius: "45% 45% 12% 12% / 32% 32% 12% 12%",
          opacity: 0.4,
          filter: "grayscale(1) contrast(0.85) brightness(1.15)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar}
          alt="Miniatura del avatar Roblox"
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = AVATAR_FALLBACK;
          }}
          className="h-full w-full object-cover"
        />
      </div>

      {/* Firma */}
      <p
        className="absolute truncate italic text-black"
        style={{
          left: "4.0%",
          top: "87.8%",
          width: "30%",
          fontFamily: '"Segoe Script", "Brush Script MT", cursive',
          fontSize: "2.15cqw",
          fontWeight: 400,
        }}
      >
        {signature || "Firma del ciudadano"}
      </p>

      {/* Aviso visible en la propia credencial para distinguirla de un documento oficial */}
      <span
        className="absolute bottom-[1.5%] right-[2.5%] rounded-sm bg-white/90 px-[0.55%] py-[0.25%] font-bold uppercase tracking-wide text-red-800"
        style={{ fontSize: "0.75cqw" }}
      >
        {preview ? "Vista previa RP · No oficial" : "Credencial RP · No oficial"}
      </span>
    </article>
  );
}
