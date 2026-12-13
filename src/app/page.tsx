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
import DesktopSettingsSection, {
  DEFAULT_DESKTOP_WALLPAPER,
} from "@/components/sections/DesktopSettingsSection";
import ButterflyBackground from "@/components/ButterflyBackground";
import { Toast } from "@/components/ui";
import { useCitizen } from "@/hooks/useCitizen";
import { usePanelAccess } from "@/hooks/usePanelAccess";
import type { Tab } from "@/lib/types";

function PortalContent() {
  const [tab, setTab] = useState<Tab | null>(null);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [windowExpanded, setWindowExpanded] = useState(false);
  const [wallpaper, setWallpaper] = useState(DEFAULT_DESKTOP_WALLPAPER);
  const [butterfliesEnabled, setButterfliesEnabled] = useState(true);
  const [pinnedApps, setPinnedApps] = useState<Tab[]>([]);
  const [settingsReady, setSettingsReady] = useState(false);
  const portal = useCitizen();
  const { access } = usePanelAccess(portal.status === "authenticated");
  const suspended = portal.sanciones.some((sanction) => sanction.status === "ACTIVA");
  const tabs = TABS.filter((item) => {
    if (item.id === "economia") return !suspended;
    return true;
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem("bogota-city-desktop-settings");
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (typeof parsed === "object" && parsed !== null) {
          const settings = parsed as {
            wallpaper?: unknown;
            butterfliesEnabled?: unknown;
            pinnedApps?: unknown;
          };
          if (
            typeof settings.wallpaper === "string" &&
            (settings.wallpaper === DEFAULT_DESKTOP_WALLPAPER ||
              /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(settings.wallpaper))
          ) {
            setWallpaper(settings.wallpaper);
          }
          if (typeof settings.butterfliesEnabled === "boolean") {
            setButterfliesEnabled(settings.butterfliesEnabled);
          }
          if (Array.isArray(settings.pinnedApps)) {
            setPinnedApps(Array.from(new Set(settings.pinnedApps.filter(isTab))));
          }
        }
      }
    } catch (error) {
      console.error("No se pudieron cargar las preferencias del escritorio:", error);
      portal.notify("error", "No se pudieron cargar las preferencias guardadas.");
    } finally {
      setSettingsReady(true);
    }
  }, [portal.notify]);

  useEffect(() => {
    if (!settingsReady) return;
    try {
      localStorage.setItem(
        "bogota-city-desktop-settings",
        JSON.stringify({ wallpaper, butterfliesEnabled, pinnedApps }),
      );
    } catch (error) {
      console.error("No se pudieron guardar las preferencias del escritorio:", error);
      portal.notify("error", "No se pudieron guardar las preferencias; el almacenamiento del navegador está lleno.");
    }
  }, [settingsReady, wallpaper, butterfliesEnabled, pinnedApps, portal.notify]);

  useEffect(() => {
    if (tab === "economia" && suspended) {
      setTab("cedula");
    }
  }, [tab, suspended]);

  const changeTab = (next: Tab | null) => {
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
  const activeApp = tab ? tabs.find((item) => item.id === tab) : null;

  return (
    <main
      className="windows-shell"
      data-default-wallpaper={wallpaper === DEFAULT_DESKTOP_WALLPAPER ? "true" : "false"}
      style={{
        backgroundImage: `linear-gradient(rgba(2, 8, 20, .14), rgba(2, 8, 20, .38)), url("${wallpaper}")`,
        backgroundPosition: "center",
        backgroundSize: "cover",
        backgroundRepeat: "no-repeat",
      }}
    >
      {butterfliesEnabled && <ButterflyBackground />}
      <Header
        tabs={tabs}
        tab={tab}
        onTab={changeTab}
        session={portal.session}
        status={portal.status}
        citizen={portal.citizen}
      />

      <Toast message={portal.message} />
      <div className="windows-workspace" data-app-open={activeApp ? "true" : "false"}>
        <DesktopShortcuts tabs={desktopApps} onTab={changeTab} />
        {activeApp && (
          <WindowsAppWindow
            title={activeApp.label}
            Icon={activeApp.Icon}
            expanded={windowExpanded}
            onToggleExpanded={() => setWindowExpanded((expanded) => !expanded)}
            onClose={() => changeTab(null)}
          >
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
              {tab === "configuracion" && (
                <DesktopSettingsSection
                  wallpaper={wallpaper}
                  butterfliesEnabled={butterfliesEnabled}
                  onWallpaperChange={setWallpaper}
                  onButterfliesChange={setButterfliesEnabled}
                  availableApps={tabs.map(({ id, label }) => ({ id, label }))}
                  pinnedApps={pinnedApps}
                  onPinnedAppsChange={setPinnedApps}
                  onResetWallpaper={() => setWallpaper(DEFAULT_DESKTOP_WALLPAPER)}
                />
              )}
            </div>
          </WindowsAppWindow>
        )}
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
        pinnedApps={pinnedApps}
        tab={tab}
        onTab={changeTab}
        onHome={() => changeTab(null)}
        startMenuOpen={startMenuOpen}
        onToggleStart={() => setStartMenuOpen((open) => !open)}
      />
    </main>
  );
}

function isTab(value: unknown): value is Tab {
  return typeof value === "string" && TABS.some((app) => app.id === value);
}

export default function HomePage() {
  return (
    <SessionProvider>
      <PortalContent />
    </SessionProvider>
  );
}
