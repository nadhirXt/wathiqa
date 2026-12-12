import type React from "react";
import {
  generatePublishTemplate,
  type PublishTemplateId,
} from "../../packages/transpilers/index.ts";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import type { CreatedProDocumentPayload } from "../panels/NewDocumentWizardModal.tsx";
import { useDocumentStore } from "../stores/useDocumentStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";

export interface WelcomeScreenProps {
  onCreateFromTemplate: (payload: CreatedProDocumentPayload) => void;
  onStartBlank: () => void;
  onOpenFile: (filePath: string) => Promise<void>;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onCreateFromTemplate,
  onStartBlank,
  onOpenFile,
}) => {
  const uiLang = useUiStore((s) => s.uiLang);
  const recentDocuments = useUiStore((s) => s.recentDocuments);
  const setShowWelcomeScreen = useUiStore((s) => s.setShowWelcomeScreen);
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

  return (
    <section className="wq-welcome-shell" aria-label={t.welcomeTitle}>
      <div className="wq-welcome-card-container">
        <header className="wq-welcome-header">
          <div className="wq-welcome-brand-row">
            <span className="wq-brand-mark" aria-hidden="true" />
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
              <span className="wq-welcome-badge" dir="ltr">
                {card.badge}
              </span>
              <strong>{card.title}</strong>
              <span>{card.desc}</span>
            </button>
          ))}
        </div>

        <div className="wq-welcome-actions-row">
          <button
            type="button"
            className="wq-btn wq-btn-primary"
            onClick={() => {
              setShowWelcomeScreen(false);
              setSidebarCollapsed(false);
              setSidebarTab("files");
            }}
          >
            {t.welcomeOpenTexBtn}
          </button>
          <button
            type="button"
            className="wq-btn"
            onClick={() => {
              setShowWelcomeScreen(false);
              onStartBlank();
            }}
          >
            {t.welcomeBlankBtn}
          </button>
        </div>

        <div className="wq-welcome-recent-block">
          <h2>{t.welcomeRecentTitle}</h2>
          {recentDocuments.length > 0 ? (
            <ul className="wq-welcome-recent-list">
              {recentDocuments.map((item) => (
                <li key={item.path}>
                  <button
                    type="button"
                    className="wq-welcome-recent-item"
                    onClick={() => {
                      setShowWelcomeScreen(false);
                      void onOpenFile(item.path);
                    }}
                  >
                    <strong dir="ltr">{item.fileName}</strong>
                    <span dir="ltr">{item.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : texEntries.length > 0 ? (
            <ul className="wq-welcome-recent-list">
              {texEntries.map((item) => (
                <li key={item.path}>
                  <button
                    type="button"
                    className="wq-welcome-recent-item"
                    onClick={() => {
                      setShowWelcomeScreen(false);
                      void onOpenFile(item.path);
                    }}
                  >
                    <strong dir="ltr">{item.name}</strong>
                    <span dir="ltr">{item.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="wq-welcome-recent-empty">{t.welcomeRecentEmpty}</p>
          )}
        </div>
      </div>
    </section>
  );
};
