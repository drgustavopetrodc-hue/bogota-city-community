"use client";

import { SessionProvider } from "next-auth/react";
import { useEffect, useState } from "react";
import { Header, MobileNav, TABS } from "@/components/Navigation";
import CedulaSection from "@/components/sections/CedulaSection";
import EconomySection from "@/components/sections/EconomySection";
import HomeSection from "@/components/sections/HomeSection";
import PanelsSection from "@/components/sections/PanelsSection";
import { Toast } from "@/components/ui";
import { useCitizen } from "@/hooks/useCitizen";
import { usePanelAccess } from "@/hooks/usePanelAccess";
import type { Tab } from "@/lib/types";

function PortalContent() {
  const [tab, setTab] = useState<Tab>("inicio");
  const portal = useCitizen();
  const { access, hasAny } = usePanelAccess(portal.status === "authenticated");
  const suspended = portal.sanciones.some((sanction) => sanction.status === "ACTIVA");
  const tabs = TABS.filter((item) => {
    if (item.id === "paneles") return hasAny;
    if (item.id === "economia") return !suspended;
    return true;
  });

  useEffect(() => {
    if ((tab === "economia" && suspended) || (tab === "paneles" && !hasAny)) {
      setTab("cedula");
    }
  }, [tab, suspended, hasAny]);

  const changeTab = (next: Tab) => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 pb-28 pt-3 sm:px-6 sm:pt-4 md:pb-16 lg:px-8">
      <Header
        tabs={tabs}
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
            activeCharacter={portal.activeCharacter}
            hasSecondCharacter={portal.hasSecondCharacter}
            switchCharacter={portal.switchCharacter}
            form={portal.form}
            loading={portal.loading}
            updateForm={portal.updateForm}
            generateNuip={portal.generateNuip}
            registerCitizen={portal.registerCitizen}
            registerSecondCharacter={portal.registerSecondCharacter}
            purchaseVehicle={portal.purchaseVehicle}
            purchaseVehiclePermit={portal.purchaseVehiclePermit}
            payFine={portal.payFine}
            sanciones={portal.sanciones}
            notify={portal.notify}
          />
        )}
        {tab === "economia" && (
          <EconomySection
            session={portal.session}
            citizen={portal.citizen}
            invoices={portal.invoices}
            loading={portal.loading}
            operateBank={portal.operateBank}
            payInvoice={portal.payInvoice}
            onTab={changeTab}
          />
        )}
        {tab === "paneles" && <PanelsSection access={access} />}
      </div>

      <footer className="mt-14 text-center text-xs text-slate-500">
        Bogota City Community · Comunidad de roleplay en ER:LC · Las credenciales son ficticias y no oficiales.
      </footer>

      <MobileNav tabs={tabs} tab={tab} onTab={changeTab} />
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
