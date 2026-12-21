import type React from "react";
import {
  generatePublishTemplate,
  PUBLISH_TEMPLATES_CATALOG,
  type PublishTemplateId,
} from "../../packages/transpilers/index.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import type { CreatedProDocumentPayload } from "../panels/NewDocumentWizardModal.tsx";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import { IconArrowRight, IconFileText, IconFolder, IconPlus } from "./UiIcons.tsx";

export interface WelcomeScreenProps {
  onCreateFromTemplate: (payload: CreatedProDocumentPayload) => void;
  onStartBlank: () => void;
  onOpenFile: (filePath: string) => Promise<void>;
  onBrowseOpenFile?: () => Promise<void>;
  onImportDocx?: () => void;
}

const TemplateMiniPreview: React.FC<{ id: PublishTemplateId }> = ({ id }) => {
  if (id === "thesis-memoir") {
    return (
      <svg className="wq-welcome-thumb" viewBox="0 0 64 82" aria-hidden="true">
        <rect x="2" y="2" width="60" height="78" rx="3" fill="#ffffff" stroke="#d0d6e0" strokeWidth="1.2" />
        <rect x="7" y="7" width="50" height="68" rx="1.5" fill="none" stroke="#1e3a5f" strokeWidth="0.9" strokeOpacity="0.45" />
        <rect x="18" y="14" width="28" height="3" rx="1.5" fill="#1e3a5f" opacity="0.4" />
        <rect x="12" y="29" width="40" height="4.5" rx="1.5" fill="#1e3a5f" />
        <rect x="17" y="37" width="30" height="3" rx="1.5" fill="#3b6fd9" opacity="0.7" />
        <line x1="20" y1="47" x2="44" y2="47" stroke="#c9942e" strokeWidth="1.5" />
        <rect x="20" y="56" width="24" height="2.5" rx="1" fill="#94a3b8" />
        <rect x="24" y="62" width="16" height="2.5" rx="1" fill="#cbd5e1" />
      </svg>
    );
  }
  if (id === "corporate-report") {
    return (
      <svg className="wq-welcome-thumb" viewBox="0 0 64 82" aria-hidden="true">
        <rect x="2" y="2" width="60" height="78" rx="3" fill="#ffffff" stroke="#d0d6e0" strokeWidth="1.2" />
        <rect x="2" y="2" width="60" height="17" rx="3" fill="#1e3a5f" />
        <rect x="8" y="8" width="28" height="3.5" rx="1.5" fill="#ffffff" />
        <rect x="8" y="13.5" width="18" height="2" rx="1" fill="#a9c1f2" />
        <rect x="8" y="26" width="22" height="3" rx="1" fill="#3b6fd9" />
        <rect x="8" y="32" width="48" height="2.2" rx="1" fill="#cbd5e1" />
        <rect x="8" y="37" width="42" height="2.2" rx="1" fill="#cbd5e1" />
        <rect x="8" y="45" width="48" height="15" rx="2" fill="#f1f5fe" stroke="#cbd5e1" strokeWidth="0.9" />
        <line x1="8" y1="50" x2="56" y2="50" stroke="#3b6fd9" strokeWidth="0.9" strokeOpacity="0.45" />
        <rect x="8" y="65" width="38" height="2.2" rx="1" fill="#cbd5e1" />
      </svg>
    );
  }
  if (id === "td-exam-sheet") {
    return (
      <svg className="wq-welcome-thumb" viewBox="0 0 64 82" aria-hidden="true">
        <rect x="2" y="2" width="60" height="78" rx="3" fill="#ffffff" stroke="#d0d6e0" strokeWidth="1.2" />
        <rect x="8" y="8" width="48" height="9" rx="2" fill="#eef2ff" stroke="#3b6fd9" strokeWidth="0.9" />
        <rect x="13" y="11.5" width="26" height="2.5" rx="1" fill="#1e3a8a" />
        <rect x="8" y="23" width="18" height="3" rx="1.5" fill="#3b6fd9" />
        <rect x="8" y="29" width="48" height="2" rx="1" fill="#cbd5e1" />
        <rect x="8" y="33.5" width="44" height="2" rx="1" fill="#cbd5e1" />
        <rect x="8" y="40" width="48" height="14" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.8" />
        <rect x="8" y="40" width="3" height="14" rx="1" fill="#0f766e" />
        <rect x="15" y="45" width="30" height="2.5" rx="1" fill="#64748b" />
        <rect x="8" y="60" width="18" height="3" rx="1.5" fill="#3b6fd9" />
        <rect x="8" y="66" width="40" height="2" rx="1" fill="#cbd5e1" />
      </svg>
    );
  }
  return (
    <svg className="wq-welcome-thumb is-landscape" viewBox="0 0 88 54" aria-hidden="true">
      <rect x="2" y="2" width="84" height="50" rx="3" fill="#ffffff" stroke="#d0d6e0" strokeWidth="1.2" />
      <rect x="2" y="2" width="84" height="12" rx="3" fill="#1e3a5f" />
      <rect x="8" y="6.5" width="34" height="3" rx="1.2" fill="#ffffff" />
      <rect x="8" y="20" width="32" height="22" rx="2" fill="#f1f5fe" stroke="#cbd5e1" strokeWidth="0.8" />
      <rect x="12" y="25" width="22" height="2.5" rx="1" fill="#3b6fd9" />
      <rect x="12" y="30" width="24" height="2" rx="1" fill="#94a3b8" />
      <rect x="12" y="34.5" width="18" height="2" rx="1" fill="#cbd5e1" />
      <rect x="46" y="20" width="34" height="22" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.8" />
      <circle cx="63" cy="31" r="6" fill="none" stroke="#c9942e" strokeWidth="1.5" />
    </svg>
  );
};

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onCreateFromTemplate,
  onStartBlank,
  onOpenFile,
  onBrowseOpenFile,
  onImportDocx,
}) => {
  const uiLang = useUiStore((s) => s.uiLang);
  const recentDocuments = useUiStore((s) => s.recentDocuments);
  const setShowWelcomeScreen = useUiStore((s) => s.setShowWelcomeScreen);
  const setShowNewDocWizard = useUiStore((s) => s.setShowNewDocWizard);
  const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
  const setSidebarTab = useUiStore((s) => s.setSidebarTab);
  const entries = useDocumentStore((s) => s.entries);

  const t = UI_TRANSLATIONS[uiLang];

  const texEntries = entries
    .filter((entry) => !entry.isDir && !entry.isImage && /\.tex$/i.test(entry.name))
    .slice(0, 5);

  const startTemplate = (templateId: PublishTemplateId) => {
    const generated = generatePublishTemplate(templateId);
    setShowWelcomeScreen(false);
    onCreateFromTemplate({
      texContent: generated.texContent,
      themeConfig: generated.themeConfig,
      themeJson: generated.themeJson,
      themeTex: generated.themeTex,
    });
  };

  const cards: ReadonlyArray<{
    id: PublishTemplateId;
    title: string;
    desc: string;
    badge: string;
  }> = [
    {
      id: "thesis-memoir",
      title: t.welcomeCardThesis,
      desc: t.welcomeCardThesisDesc,
      badge: "report · 12 pt",
    },
    {
      id: "corporate-report",
      title: t.welcomeCardReport,
      desc: t.welcomeCardReportDesc,
      badge: "report · 11 pt",
    },
    {
      id: "td-exam-sheet",
      title: t.welcomeCardTd,
      desc: t.welcomeCardTdDesc,
      badge: "article · TD",
    },
    {
      id: "beamer-presentation",
      title: t.welcomeCardBeamer,
      desc: t.welcomeCardBeamerDesc,
      badge: "beamer · 16:9",
    },
  ];

  const recentList =
    recentDocuments.length > 0
      ? recentDocuments.map((item) => ({ name: item.fileName, path: item.path }))
      : texEntries.map((item) => ({ name: item.name, path: item.path }));

  return (
    <section className="wq-welcome-shell" aria-label={t.welcomeTitle}>
      <div className="wq-welcome-card-container">
        <header className="wq-welcome-header">
          <div className="wq-welcome-brand-row">
            <img src="/wathiqa-logo.svg" alt="" className="wq-brand-logo is-lg" aria-hidden="true" />
            <span className="wq-welcome-brand-name">{t.brandName}</span>
          </div>
          <h1>{t.welcomeTitle}</h1>
          <p>{t.welcomeSubtitle}</p>
        </header>

        <div className="wq-welcome-grid">
          {cards.map((card) => (
            <button
              key={card.id}
              type="button"
              className="wq-welcome-template-card"
              onClick={() => startTemplate(card.id)}
            >
              <div className="wq-welcome-thumb-wrap">
                <TemplateMiniPreview id={card.id} />
              </div>
              <div className="wq-welcome-template-body">
                <div className="wq-welcome-template-top">
                  <span className="wq-welcome-badge" dir="ltr">
                    {card.badge}
                  </span>
                  <span className="wq-welcome-arrow" aria-hidden="true">
                    <IconArrowRight size={16} />
                  </span>
                </div>
                <strong>{card.title}</strong>
                <span className="wq-welcome-template-desc">{card.desc}</span>
              </div>
            </button>
          ))}
        </div>

        <div className="wq-welcome-actions-row">
          <button
            type="button"
            className="wq-welcome-btn wq-welcome-btn-primary"
            onClick={() => {
              if (onBrowseOpenFile) {
                void onBrowseOpenFile();
                return;
              }
              setShowWelcomeScreen(false);
              setSidebarCollapsed(false);
              setSidebarTab("files");
            }}
          >
            <IconFolder size={16} />
            <span>{t.welcomeOpenTexBtn}</span>
          </button>
          {onImportDocx && (
            <button
              type="button"
              className="wq-welcome-btn wq-welcome-btn-secondary"
              onClick={onImportDocx}
            >
              <IconFileText size={16} />
              <span>{t.welcomeImportDocxBtn}</span>
            </button>
          )}
          <button
            type="button"
            className="wq-welcome-btn wq-welcome-btn-secondary"
            onClick={() => {
              setShowWelcomeScreen(false);
              setShowNewDocWizard(true);
            }}
          >
            <IconFileText size={16} />
            <span>
              {t.welcomeAllTemplatesBtn} ({PUBLISH_TEMPLATES_CATALOG.length})
            </span>
          </button>
          <button
            type="button"
            className="wq-welcome-btn wq-welcome-btn-secondary"
            onClick={() => {
              setShowWelcomeScreen(false);
              onStartBlank();
            }}
          >
            <IconPlus size={16} />
            <span>{t.welcomeBlankBtn}</span>
          </button>
        </div>

        <div className="wq-welcome-recent-block">
          <h2>{t.welcomeRecentTitle}</h2>
          {recentList.length > 0 ? (
            <ul className="wq-welcome-recent-list">
              {recentList.map((item) => (
                <li key={item.path}>
                  <button
                    type="button"
                    className="wq-welcome-recent-item"
                    onClick={() => {
                      setShowWelcomeScreen(false);
                      void onOpenFile(item.path);
                    }}
                  >
                    <span className="wq-welcome-recent-main">
                      <IconFileText size={16} />
                      <strong dir="ltr">{item.name}</strong>
                    </span>
                    <span className="wq-welcome-recent-path" dir="ltr">
                      {item.path}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="wq-welcome-recent-empty">{t.welcomeRecentEmpty}</p>
          )}
        </div>

        <div className="wq-welcome-footer-shortcuts" aria-hidden="true">
          <span>
            <kbd className="wq-kbd-light" dir="ltr">Ctrl+K</kbd> {t.btnCommandPalette}
          </span>
          <span>
            <kbd className="wq-kbd-light" dir="ltr">F5</kbd> {t.btnPreviewPdf}
          </span>
          <span>
            <kbd className="wq-kbd-light" dir="ltr">Ctrl+Shift+E</kbd> Code
          </span>
        </div>
      </div>
    </section>
  );
};
