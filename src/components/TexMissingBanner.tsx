import type React from "react";
import { UI_TRANSLATIONS } from "../i18n/index.ts";
import { useCompilerStore } from "../stores/useCompilerStore.ts";
import { useUiStore } from "../stores/useUiStore.ts";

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
          className="wq-btn wq-btn-primary"
          onClick={() => setShowTexEnvModal(true)}
        >
          {t.texMissingConfigBtn}
        </button>
        <button
          type="button"
          className="wq-btn-inline"
          onClick={dismissTexBanner}
        >
          {t.close}
        </button>
      </div>
    </div>
  );
};
