import type React from "react";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";
import { IconClose, IconSettings } from "./UiIcons.tsx";

export const TexMissingBanner: React.FC = () => {
  const texEnvInfo = useCompilerStore((s) => s.texEnvInfo);
  const uiLang = useUiStore((s) => s.uiLang);
  const dismissed = useUiStore((s) => s.texBannerDismissed);
  const dismissTexBanner = useUiStore((s) => s.dismissTexBanner);
  const setShowTexEnvModal = useUiStore((s) => s.setShowTexEnvModal);

  // Vérification silencieuse : rien n'est affiché tant que le scan n'est pas terminé
  // ou si au moins un compilateur LaTeX (lualatex / pdflatex / xelatex) est disponible.
  if (!texEnvInfo || dismissed) {
    return null;
  }
  const hasAnyCompiler =
    texEnvInfo.lualatex.found ||
    texEnvInfo.pdflatex.found ||
    texEnvInfo.xelatex.found;
  if (hasAnyCompiler) {
    return null;
  }

  const t = UI_TRANSLATIONS[uiLang];

  return (
    <div className="wq-tex-missing-banner" role="status">
      <div className="wq-tex-missing-text">
        <strong>{t.texMissingTitle}</strong>
        <span>{t.texMissingBody}</span>
      </div>
      <div className="wq-tex-missing-actions">
        <button
          type="button"
          className="wq-modal-btn is-sm is-primary"
          onClick={() => setShowTexEnvModal(true)}
        >
          <IconSettings size={13} />
          <span>{t.texMissingConfigBtn}</span>
        </button>
        <button
          type="button"
          className="wq-modal-close-btn"
          onClick={dismissTexBanner}
          aria-label={t.close}
          title={t.close}
        >
          <IconClose size={14} />
        </button>
      </div>
    </div>
  );
};
