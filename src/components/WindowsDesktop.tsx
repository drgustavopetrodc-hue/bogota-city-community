"use client";

import { useMemo, useState } from "react";
import type { ComponentType, ReactNode, SVGProps } from "react";
import type { Tab } from "@/lib/types";

type AppLink = {
  id: string;
  label: string;
  description: string;
  Icon?: ComponentType<SVGProps<SVGSVGElement>>;
  tab?: Tab;
  href?: string;
};

export function WhatsAppMark() {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16 3.2A12.6 12.6 0 0 0 5.2 22.3L3.5 28.5l6.4-1.7A12.6 12.6 0 1 0 16 3.2Z"
      />
      <path
        d="M11.5 9.5c-.3-.7-.6-.7-.9-.7h-.8c-.3 0-.8.1-1.2.6-.4.4-1.5 1.5-1.5 3.6s1.5 4.1 1.7 4.4c.2.3 2.9 4.7 7.1 6.4 3.5 1.4 4.2 1.1 5 .9.8-.1 2.4-1 2.8-2 .4-1 .4-1.8.3-2-.1-.2-.4-.3-.8-.5l-2.7-1.3c-.4-.1-.6-.2-.9.2-.3.4-1 1.3-1.3 1.6-.2.3-.5.3-.9.1-.4-.2-1.8-.7-3.4-2.2-1.3-1.1-2.1-2.5-2.4-2.9-.2-.4 0-.6.2-.8.2-.2.4-.5.6-.7.2-.2.3-.4.4-.6.1-.3 0-.5 0-.7l-1.3-3.2Z"
        fill="#fff"
      />
    </svg>
  );
}

function GoogleMark() {
  return (
    <span className="windows-google-mark" aria-hidden="true">
      <span>G</span>
    </span>
  );
}

function ShortcutIcon({ app }: { app: AppLink }) {
  if (app.href === "https://www.google.com") return <GoogleMark />;
  if (app.href === "https://web.whatsapp.com") {
    return <span className="windows-whatsapp-mark"><WhatsAppMark /></span>;
  }
  const Icon = app.Icon;
  return (
    <span className={`windows-native-app-icon app-icon-${app.id}`}>
      {Icon ? <Icon /> : app.label.slice(0, 1)}
    </span>
  );
}

function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

export function DesktopShortcuts({
  tabs,
  onTab,
}: {
  tabs: AppLink[];
  onTab: (tab: Tab) => void;
}) {
  const shortcuts: AppLink[] = [
    ...tabs,
    {
      id: "google",
      label: "Google",
      description: "Buscar en la web",
      href: "https://www.google.com",
    },
    {
      id: "whatsapp",
      label: "WhatsApp",
      description: "Mensajería personal",
      href: "https://web.whatsapp.com",
    },
  ];

  return (
    <aside className="windows-desktop-shortcuts" aria-label="Aplicaciones del escritorio">
      {shortcuts.map((app) => (
        <button
          key={app.id}
          type="button"
          className="windows-desktop-shortcut"
          onClick={() => app.tab ? onTab(app.tab) : app.href && openExternal(app.href)}
          title={app.description}
        >
          <ShortcutIcon app={app} />
          <span>{app.label}</span>
        </button>
      ))}
    </aside>
  );
}

export function WindowsAppWindow({
  title,
  Icon,
  children,
  expanded,
  onToggleExpanded,
  onClose,
}: {
  title: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  children: ReactNode;
  expanded: boolean;
  onToggleExpanded: () => void;
  onClose: () => void;
}) {
  return (
    <section className={`windows-app-window ${expanded ? "is-expanded" : ""}`} aria-label={`${title} app`}>
      <div className="windows-window-titlebar">
        <span className="windows-window-title">
          <span className="windows-window-app-icon"><Icon /></span>
          <span>{title}</span>
        </span>
        <div className="windows-window-controls">
          <button type="button" onClick={onClose} aria-label="Minimizar ventana" title="Minimizar">
            <span className="window-minimize" />
          </button>
          <button type="button" onClick={onToggleExpanded} aria-label={expanded ? "Restaurar ventana" : "Maximizar ventana"} title={expanded ? "Restaurar" : "Maximizar"}>
            <span className="window-maximize" />
          </button>
          <button type="button" onClick={onClose} aria-label="Cerrar ventana" title="Cerrar" className="window-close">
            <span>×</span>
          </button>
        </div>
      </div>
      <div className="windows-window-content">{children}</div>
    </section>
  );
}

export function WindowsStartMenu({
  tabs,
  onTab,
  onClose,
}: {
  tabs: AppLink[];
  onTab: (tab: Tab) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const apps: AppLink[] = [
    ...tabs,
    {
      id: "google",
      label: "Google",
      description: "Buscador web",
      href: "https://www.google.com",
    },
    {
      id: "whatsapp",
      label: "WhatsApp",
      description: "WhatsApp Web",
      href: "https://web.whatsapp.com",
    },
  ];
  const filtered = useMemo(() => {
    const value = query.trim().toLocaleLowerCase("es-CO");
    return value
      ? apps.filter((app) => `${app.label} ${app.description}`.toLocaleLowerCase("es-CO").includes(value))
      : apps;
  }, [apps, query]);

  const launch = (app: AppLink) => {
    if (app.tab) onTab(app.tab);
    else if (app.href) openExternal(app.href);
    onClose();
  };

  return (
    <section className="windows-start-menu" aria-label="Menú Inicio">
      <label className="windows-start-search">
        <span aria-hidden="true">⌕</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar aplicaciones"
          aria-label="Buscar aplicaciones"
        />
      </label>
      <div className="windows-start-heading">
        <strong>Anclado</strong>
        <span>Bogota City OS</span>
      </div>
      {filtered.length ? (
        <div className="windows-start-apps">
          {filtered.map((app) => (
            <button type="button" key={app.id} onClick={() => launch(app)}>
              <ShortcutIcon app={app} />
              <span>{app.label}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="windows-start-empty">No se encontraron aplicaciones.</p>
      )}
      <div className="windows-start-footer">
        <span><span className="windows-user-dot">B</span> Bogota City</span>
        <button type="button" onClick={onClose} aria-label="Cerrar menú Inicio">⏻</button>
      </div>
    </section>
  );
}
