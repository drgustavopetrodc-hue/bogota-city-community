"use client";

import { SessionProvider } from "next-auth/react";
import { useEffect, useState } from "react";
import { Header, MobileNav, TABS } from "@/components/Navigation";
import { DesktopShortcuts, WindowsAppWindow, WindowsStartMenu } from "@/components/WindowsDesktop";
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
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [windowExpanded, setWindowExpanded] = useState(false);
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
        {tab === "paneles" && <PanelsSection access={access} />}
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
