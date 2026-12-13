"use client";

import { SessionProvider, signIn, signOut, useSession } from "next-auth/react";

export default function AccessDeniedPage() {
  return (
    <SessionProvider>
      <AccessDeniedContent />
    </SessionProvider>
  );
}

function AccessDeniedContent() {
  const { status } = useSession();
  const authenticated = status === "authenticated";

  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 px-5 py-12 text-center text-white">
      <section className="max-w-lg rounded-2xl border border-white/10 bg-white/[.04] p-8 shadow-2xl">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-300">Bogota City Community</p>
        <h1 className="mt-4 font-display text-3xl font-semibold">Acceso restringido</h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">
          Todos los sistemas del portal están reservados exclusivamente para el rol
          {" "}<strong className="text-white">Junta Directiva</strong> de Discord.
        </p>
        <p className="mt-2 text-xs leading-5 text-slate-400">
          Si ya tienes ese rol, verifica que hayas iniciado sesión con la cuenta correcta.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {authenticated ? (
            <button type="button" onClick={() => void signOut({ callbackUrl: "/acceso-denegado" })} className="btn-ghost">
              Cambiar cuenta de Discord
            </button>
          ) : status === "unauthenticated" ? (
            <button type="button" onClick={() => void signIn("discord")} className="btn-primary">
              Iniciar sesión con Discord
            </button>
          ) : (
            <span className="text-sm text-slate-400">Verificando sesión…</span>
          )}
        </div>
      </section>
    </main>
  );
}
