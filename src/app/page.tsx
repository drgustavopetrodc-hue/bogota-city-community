"use client";

import { SessionProvider } from "next-auth/react";
import { useEffect, useState } from "react";
import { Header, MobileNav, TABS } from "@/components/Navigation";
import { DesktopShortcuts, WindowsAppWindow, WindowsStartMenu } from "@/components/WindowsDesktop";
import CedulaSection from "@/components/sections/CedulaSection";
import EconomySection from "@/components/sections/EconomySection";
import HomeSection from "@/components/sections/HomeSection";
import PanelsSection from "@/components/sections/PanelsSection";
import WhatsAppSection from "@/components/sections/WhatsAppSection";
import PonalSection from "@/components/sections/PonalSection";
import MobilitySection from "@/components/sections/MobilitySection";
import CitizenInventorySection from "@/components/sections/CitizenInventorySection";
import CitizenVehiclesSection from "@/components/sections/CitizenVehiclesSection";
import VehiclePermitSection from "@/components/sections/VehiclePermitSection";
import TramitesSection from "@/components/sections/TramitesSection";
import { Toast } from "@/components/ui";
import { useCitizen } from "@/hooks/useCitizen";
import { usePanelAccess } from "@/hooks/usePanelAccess";
import type { Tab } from "@/lib/types";

function PortalContent() {
  const [tab, setTab] = useState<Tab>("inicio");
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [windowExpanded, setWindowExpanded] = useState(false);
  const portal = useCitizen();
  const { access } = usePanelAccess(portal.status === "authenticated");
  const suspended = portal.sanciones.some((sanction) => sanction.status === "ACTIVA");
  const tabs = TABS.filter((item) => {
    if (item.id === "economia") return !suspended;
    return true;
  });

  useEffect(() => {
    if (tab === "economia" && suspended) {
      setTab("cedula");
    }
  }, [tab, suspended]);

  const changeTab = (next: Tab) => {
    setTab(next);
    setStartMenuOpen(false);
    setWindowExpanded(false);
  };
  const desktopApps = tabs.map(({ id, label, Icon }) => ({
    id,
    label,
    Icon,
    tab: id,
    description: `${label} de Bogota City`,
  }));
  const activeApp = tabs.find((item) => item.id === tab) ?? TABS[0];

  return (
    <main className="windows-shell">
      <Header
        tabs={tabs}
        tab={tab}
        onTab={changeTab}
        session={portal.session}
        status={portal.status}
        citizen={portal.citizen}
      />

      <div className="windows-workspace">
        <DesktopShortcuts tabs={desktopApps} onTab={changeTab} />
        <WindowsAppWindow
          title={activeApp.label}
          Icon={activeApp.Icon}
          expanded={windowExpanded}
          onToggleExpanded={() => setWindowExpanded((expanded) => !expanded)}
          onClose={() => changeTab("inicio")}
        >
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
        {tab === "google" && (
          <PanelsSection access={access} session={portal.session} onTab={changeTab} />
        )}
        {tab === "whatsapp" && (
          <WhatsAppSection session={portal.session} citizen={portal.citizen} onTab={changeTab} />
        )}
        {tab === "ponal" && (
          <PonalSection
            citizen={portal.citizen}
            sanctions={portal.sanciones}
            loading={portal.loading}
            payFine={portal.payFine}
            access={access}
          />
        )}
        {tab === "movilidad" && (
          <MobilitySection
            citizen={portal.citizen}
            suspended={suspended}
            notify={portal.notify}
            access={access}
          />
        )}
        {tab === "soat" && (
          <VehiclePermitSection
            citizen={portal.citizen}
            loading={portal.loading}
            type="SOAT"
            purchasePermit={portal.purchaseVehiclePermit}
          />
        )}
        {tab === "tienda" && (
          <VehiclePermitSection
            citizen={portal.citizen}
            loading={portal.loading}
            type="TECNOMECANICA"
            purchasePermit={portal.purchaseVehiclePermit}
          />
        )}
        {tab === "concesionario" && (
          <CitizenVehiclesSection
            citizen={portal.citizen}
            loading={portal.loading}
            purchaseVehicle={portal.purchaseVehicle}
            mode="dealer"
          />
        )}
        {tab === "inventario" && <CitizenInventorySection citizen={portal.citizen} />}
        {tab === "tramites" && <TramitesSection onTab={changeTab} />}
      </div>

        </WindowsAppWindow>
      </div>

      {startMenuOpen && (
        <WindowsStartMenu
          tabs={desktopApps}
          onTab={changeTab}
          onClose={() => setStartMenuOpen(false)}
        />
      )}
      <MobileNav
        tabs={tabs}
        tab={tab}
        onTab={changeTab}
        startMenuOpen={startMenuOpen}
        onToggleStart={() => setStartMenuOpen((open) => !open)}
      />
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
