"use client";

import { SessionProvider } from "next-auth/react";
import { useState } from "react";
import { Header, MobileNav } from "@/components/Navigation";
import CedulaSection from "@/components/sections/CedulaSection";
import EconomySection from "@/components/sections/EconomySection";
import HomeSection from "@/components/sections/HomeSection";
import { Toast } from "@/components/ui";
import { useCitizen } from "@/hooks/useCitizen";
import type { Tab } from "@/lib/types";

function PortalContent() {
  const [tab, setTab] = useState<Tab>("inicio");
  const portal = useCitizen();

  const changeTab = (next: Tab) => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 pb-28 pt-3 sm:px-6 sm:pt-4 md:pb-16 lg:px-8">
      <Header
        tab={tab}
        onTab={changeTab}
        session={portal.session}
        status={portal.status}
        citizen={portal.citizen}
      />

      <Toast message={portal.message} />

      {/* key = reinicia la animación de entrada al cambiar de sección */}
      <div key={tab}>
        {tab === "inicio" && (
          <HomeSection
            session={portal.session}
            status={portal.status}
            onTab={changeTab}
            onError={(text) => portal.notify("error", text)}
          />
        )}
        {tab === "cedula" && (
          <CedulaSection
            session={portal.session}
            citizen={portal.citizen}
            form={portal.form}
            loading={portal.loading}
            updateForm={portal.updateForm}
            generateNuip={portal.generateNuip}
            registerCitizen={portal.registerCitizen}
            notify={portal.notify}
          />
        )}
        {tab === "economia" && (
          <EconomySection
            session={portal.session}
            citizen={portal.citizen}
            loading={portal.loading}
            operateBank={portal.operateBank}
            onTab={changeTab}
          />
        )}
      </div>

      <footer className="mt-14 text-center text-xs text-slate-500">
        Bogota City Community · Comunidad de roleplay en ER:LC · Las credenciales son ficticias y no oficiales.
      </footer>

      <MobileNav tab={tab} onTab={changeTab} />
    </main>
  );
}

export default function HomePage() {
  return (
    <SessionProvider>
      <PortalContent />
    </SessionProvider>
  );
}
