import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 11l9-8 9 8" />
    <path d="M5 10v10h14V10" />
    <path d="M10 20v-6h4v6" />
  </Icon>
);

export const GoogleIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20.2 12.2a8.3 8.3 0 1 1-2.3-5.7" stroke="#4285F4" strokeWidth="3" />
    <path d="M17.9 6.5a8.3 8.3 0 0 1 2.3 5.7h-8" stroke="#34A853" strokeWidth="3" />
    <path d="M4.6 8.2A8.3 8.3 0 0 1 17.9 6.5" stroke="#EA4335" strokeWidth="3" />
    <path d="M4.6 8.2a8.3 8.3 0 0 0 0 8.1" stroke="#FBBC05" strokeWidth="3" />
    <path d="M4.6 16.3a8.3 8.3 0 0 0 13.3 1.4" stroke="#34A853" strokeWidth="3" />
    <path d="M17.9 17.7a8.3 8.3 0 0 0 2.3-5.5" stroke="#4285F4" strokeWidth="3" />
  </Icon>
);

export const IdIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <circle cx="9" cy="11" r="2" />
    <path d="M5.8 16c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4" />
    <path d="M15 10h3M15 13.5h3" />
  </Icon>
);

export const WalletIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 7.5A2.5 2.5 0 016.5 5H19v4" />
    <rect x="3" y="8" width="18" height="12" rx="2.5" />
    <circle cx="16.5" cy="14" r="1.2" fill="currentColor" stroke="none" />
  </Icon>
);

export const NequiIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 4v16M18 4v16M6 12h12" />
    <path d="M6 12 18 4M6 12l12 8" />
    <circle cx="12" cy="12" r="9" />
  </Icon>
);

export const CarIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m3 13 1.8-5.2A2.5 2.5 0 0 1 7.2 6h9.6a2.5 2.5 0 0 1 2.4 1.8L21 13v5h-2v-2H5v2H3v-5Z" />
    <path d="M4 13h16M7 16h.01M17 16h.01" />
  </Icon>
);

export const StoreIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 10v10h16V10M3 4h18l-1 6a3 3 0 0 1-5 1 3 3 0 0 1-6 0 3 3 0 0 1-5-1L3 4Z" />
    <path d="M9 20v-5h6v5" />
  </Icon>
);

export const ClipboardIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5" y="5" width="14" height="16" rx="2" />
    <path d="M9 5V3h6v2M8 10h8M8 14h8M8 18h5" />
  </Icon>
);

export const SettingsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" />
    <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a7.8 7.8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a7.8 7.8 0 0 1-1.7-1l-1.7.7-1.4-2.4L7.3 15a7.5 7.5 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a7.8 7.8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a7.8 7.8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7.5 7.5 0 0 1 0 2Z" />
  </Icon>
);

export const WhatsAppIcon = (p: IconProps) => (
  <svg viewBox="0 0 32 32" width="1em" height="1em" fill="none" aria-hidden="true" {...p}>
    <path fill="currentColor" d="M16 3.2A12.6 12.6 0 0 0 5.2 22.3L3.5 28.5l6.4-1.7A12.6 12.6 0 1 0 16 3.2Z" />
    <path d="M11.5 9.5c-.3-.7-.6-.7-.9-.7h-.8c-.3 0-.8.1-1.2.6-.4.4-1.5 1.5-1.5 3.6s1.5 4.1 1.7 4.4c.2.3 2.9 4.7 7.1 6.4 3.5 1.4 4.2 1.1 5 .9.8-.1 2.4-1 2.8-2 .4-1 .4-1.8.3-2-.1-.2-.4-.3-.8-.5l-2.7-1.3c-.4-.1-.6-.2-.9.2-.3.4-1 1.3-1.3 1.6-.2.3-.5.3-.9.1-.4-.2-1.8-.7-3.4-2.2-1.3-1.1-2.1-2.5-2.4-2.9-.2-.4 0-.6.2-.8.2-.2.4-.5.6-.7.2-.2.3-.5.4-.6.1-.3 0-.5 0-.7l-1.3-3.2Z" fill="#fff" />
  </svg>
);

export const CopyIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 012-2h9" />
  </Icon>
);

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 12.5l4.5 4.5L19 7" />
  </Icon>
);

export const DownloadIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 4v11" />
    <path d="M7.5 11L12 15.5 16.5 11" />
    <path d="M5 20h14" />
  </Icon>
);

export const ArrowUpRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 17L17 7" />
    <path d="M8 7h9v9" />
  </Icon>
);

export const ArrowDownIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 5v14" />
    <path d="M6.5 13.5L12 19l5.5-5.5" />
  </Icon>
);

export const RefreshIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20 11a8 8 0 00-14-4.5L4 9" />
    <path d="M4 4v5h5" />
    <path d="M4 13a8 8 0 0014 4.5L20 15" />
    <path d="M20 20v-5h-5" />
  </Icon>
);

export const ShieldIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3l8 3v6c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V6l8-3z" />
    <path d="M9 12l2.2 2.2L15.5 10" />
  </Icon>
);

export const GamepadIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2.5" y="7" width="19" height="11" rx="5" />
    <path d="M7.5 10.5v4M5.5 12.5h4" />
    <circle cx="15.5" cy="11.5" r=".9" fill="currentColor" stroke="none" />
    <circle cx="18" cy="13.5" r=".9" fill="currentColor" stroke="none" />
  </Icon>
);

export const DiscordIcon = (p: IconProps) => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" {...p}>
    <path d="M19.6 5.3A16.5 16.5 0 0015.5 4l-.2.4a15 15 0 013.6 1.8 14.8 14.8 0 00-13.8 0A15 15 0 018.7 4.4L8.5 4a16.5 16.5 0 00-4.1 1.3C1.8 9.2 1.1 13 1.4 16.8a16.6 16.6 0 005 2.5l1-1.7a10.8 10.8 0 01-1.7-.8l.4-.3a11.8 11.8 0 0010 0l.4.3c-.5.3-1.1.6-1.7.8l1 1.7a16.5 16.5 0 005-2.5c.4-4.4-.7-8.2-3.2-11.5zM8.7 14.5c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2z" />
  </svg>
);

/** Logo: mariposa estilizada */
export const ButterflyLogo = (p: IconProps) => (
  <svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true" {...p}>
    <defs>
      <linearGradient id="bf-logo" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff3a3" />
        <stop offset=".5" stopColor="#fbc815" />
        <stop offset="1" stopColor="#e8920a" />
      </linearGradient>
    </defs>
    <g fill="url(#bf-logo)" stroke="#7a4304" strokeWidth=".8" strokeLinejoin="round">
      <path d="M16 14C14 6 6 3 3 6c-2 3 1 9 6 10l7-2z" />
      <path d="M16 14c2-8 10-11 13-8 2 3-1 9-6 10l-7-2z" />
      <path d="M16 17c-5 0-9 3-8 7 1 3 6 2 8-3v-4z" />
      <path d="M16 17c5 0 9 3 8 7-1 3-6 2-8-3v-4z" />
    </g>
    <path d="M16 10v14" stroke="#3a2508" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
