import type React from "react";

export interface UiIconProps {
  size?: number;
  className?: string;
}

const baseProps = (size: number, className?: string): React.SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  className: className ? `wq-icon ${className}` : "wq-icon",
});

export const IconSidebar: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className ? `wq-icon-directional ${className}` : "wq-icon-directional")}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <line x1="9" y1="4" x2="9" y2="20" />
  </svg>
);

export const IconPlus: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

export const IconSave: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </svg>
);

export const IconImage: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="m21 15-4.5-4.5a1.5 1.5 0 0 0-2.1 0L6 19" />
  </svg>
);

export const IconTable: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <line x1="3" y1="10" x2="21" y2="10" />
    <line x1="3" y1="15" x2="21" y2="15" />
    <line x1="9" y1="4" x2="9" y2="20" />
    <line x1="15" y1="4" x2="15" y2="20" />
  </svg>
);

export const IconCoverPage: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="5" y="3" width="14" height="18" rx="2" />
    <line x1="8.5" y1="8" x2="15.5" y2="8" />
    <line x1="9.5" y1="12" x2="14.5" y2="12" />
    <line x1="10.5" y1="16.5" x2="13.5" y2="16.5" />
  </svg>
);

export const IconTikz: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="4" width="7" height="6" rx="1.5" />
    <circle cx="17.5" cy="16.5" r="3.5" />
    <path d="M10 7h4a3 3 0 0 1 3 3v3" />
    <polyline points="14.5 10.5 17 13 19.5 10.5" />
  </svg>
);

export const IconPalette: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
    <circle cx="13" cy="8.5" r="1" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
    <path d="M12 21c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.4-.7-.4-1.1 0-.9.7-1.4 1.6-1.4H16a5 5 0 0 0 5-5" />
  </svg>
);

export const IconSearch: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="11" cy="11" r="7" />
    <line x1="20" y1="20" x2="16.2" y2="16.2" />
  </svg>
);

export const IconCode: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
);

export const IconPdf: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <polyline points="14 3 14 8 19 8" />
    <line x1="9" y1="13" x2="15" y2="13" />
    <line x1="9" y1="17" x2="13" y2="17" />
  </svg>
);

export const IconSettings: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

export const IconFolder: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </svg>
);

export const IconFileText: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <polyline points="14 3 14 8 19 8" />
    <line x1="9" y1="12" x2="15" y2="12" />
    <line x1="9" y1="16" x2="15" y2="16" />
  </svg>
);

export const IconOutline: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="8" y1="12" x2="20" y2="12" />
    <line x1="8" y1="18" x2="17" y2="18" />
    <circle cx="4.5" cy="12" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="4.5" cy="18" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

export const IconUndo: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className ? `wq-icon-directional ${className}` : "wq-icon-directional")}>
    <polyline points="9 14 4 9 9 4" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  </svg>
);

export const IconRedo: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className ? `wq-icon-directional ${className}` : "wq-icon-directional")}>
    <polyline points="15 14 20 9 15 4" />
    <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
  </svg>
);

export const IconAlignLeft: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="4" y1="11" x2="15" y2="11" />
    <line x1="4" y1="16" x2="18" y2="16" />
    <line x1="4" y1="20" x2="13" y2="20" />
  </svg>
);

export const IconAlignCenter: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="6.5" y1="11" x2="17.5" y2="11" />
    <line x1="5" y1="16" x2="19" y2="16" />
    <line x1="8" y1="20" x2="16" y2="20" />
  </svg>
);

export const IconAlignRight: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="9" y1="11" x2="20" y2="11" />
    <line x1="6" y1="16" x2="20" y2="16" />
    <line x1="11" y1="20" x2="20" y2="20" />
  </svg>
);

export const IconAlignJustify: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="4" y1="11" x2="20" y2="11" />
    <line x1="4" y1="16" x2="20" y2="16" />
    <line x1="4" y1="20" x2="20" y2="20" />
  </svg>
);

export const IconListBullet: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className ? `wq-icon-directional ${className}` : "wq-icon-directional")}>
    <line x1="9" y1="6" x2="20" y2="6" />
    <line x1="9" y1="12" x2="20" y2="12" />
    <line x1="9" y1="18" x2="20" y2="18" />
    <circle cx="5" cy="6" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="18" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const IconListOrdered: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className ? `wq-icon-directional ${className}` : "wq-icon-directional")}>
    <line x1="10" y1="6" x2="20" y2="6" />
    <line x1="10" y1="12" x2="20" y2="12" />
    <line x1="10" y1="18" x2="20" y2="18" />
    <path d="M4 6h1.5v4" />
    <path d="M4 10h3" />
    <path d="M4 15.5a1.5 1.5 0 0 1 3 0c0 1-3 2-3 3h3" />
  </svg>
);

export const IconQuote: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M10 8H6a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v2a2 2 0 0 1-2 2" />
    <path d="M20 8h-4a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v2a2 2 0 0 1-2 2" />
  </svg>
);

export const IconGrid: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <line x1="9" y1="3" x2="9" y2="21" />
    <line x1="15" y1="3" x2="15" y2="21" />
    <line x1="3" y1="9" x2="21" y2="9" />
    <line x1="3" y1="15" x2="21" y2="15" />
  </svg>
);

export const IconArrowRight: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className ? `wq-icon-directional ${className}` : "wq-icon-directional")}>
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="13 6 19 12 13 18" />
  </svg>
);

export const IconClose: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

export const IconTrash: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <line x1="10" y1="11" x2="10" y2="17" />
    <line x1="14" y1="11" x2="14" y2="17" />
  </svg>
);

export const IconCopy: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const IconCheck: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

export const IconMagnet: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M6 4v7a6 6 0 0 0 12 0V4" />
    <line x1="4" y1="4" x2="8" y2="4" />
    <line x1="16" y1="4" x2="20" y2="4" />
    <line x1="6" y1="8" x2="9" y2="8" />
    <line x1="15" y1="8" x2="18" y2="8" />
  </svg>
);

export const IconBringFront: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M4 16V6a2 2 0 0 1 2-2h10" />
  </svg>
);

export const IconSendBack: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="4" y="4" width="12" height="12" rx="2" />
    <path d="M20 8v10a2 2 0 0 1-2 2H8" />
  </svg>
);

export const IconArrowUp: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="12" y1="19" x2="12" y2="5" />
    <polyline points="6 11 12 5 18 11" />
  </svg>
);

export const IconArrowDown: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <polyline points="6 13 12 19 18 13" />
  </svg>
);

export const IconAlignCenterV: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="3" y1="12" x2="21" y2="12" />
    <polyline points="8 7 12 11 16 7" />
    <polyline points="8 17 12 13 16 17" />
  </svg>
);

export const IconDistributeH: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <line x1="4" y1="4" x2="4" y2="20" />
    <line x1="20" y1="4" x2="20" y2="20" />
    <rect x="9" y="7" width="6" height="10" rx="1.5" />
  </svg>
);

export const IconLayers: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="12 3 2 8 12 13 22 8 12 3" />
    <polyline points="2 13 12 18 22 13" />
    <polyline points="2 17.5 12 22.5 22 17.5" />
  </svg>
);

export const IconPlay: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polygon points="6 4 20 12 6 20 6 4" />
  </svg>
);

export const IconRefresh: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <polyline points="21 3 21 9 15 9" />
  </svg>
);

export const IconDownload: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

export const IconSpellcheck: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="m6 16 6-12 6 12" />
    <path d="M8 12h8" />
    <path d="m14 19 2 2 4-4" />
  </svg>
);

export const IconMoreHorizontal: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const IconChevronDown: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export const IconPin: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M12 17v5" />
    <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
  </svg>
);

export const IconMove: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <polyline points="5 9 2 12 5 15" />
    <polyline points="9 5 12 2 15 5" />
    <polyline points="15 19 12 22 9 19" />
    <polyline points="19 9 22 12 19 15" />
    <line x1="2" y1="12" x2="22" y2="12" />
    <line x1="12" y1="2" x2="12" y2="22" />
  </svg>
);

export const IconDefinitionList: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className ? `wq-icon-directional ${className}` : "wq-icon-directional")}>
    <line x1="4" y1="6" x2="10" y2="6" />
    <line x1="8" y1="10" x2="20" y2="10" />
    <line x1="4" y1="15" x2="10" y2="15" />
    <line x1="8" y1="19" x2="20" y2="19" />
  </svg>
);

export const IconLock: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export const IconUnlock: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
  </svg>
);

export const IconRotateCw: React.FC<UiIconProps> = ({ size = 16, className }) => (
  <svg {...baseProps(size, className)}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <polyline points="21 3 21 9 15 9" />
  </svg>
);


