import type React from "react";
import { memo, useEffect, useState } from "react";
import {
  type BundlePreset,
  type BundlePreview,
  exportProjectZipBytes,
  previewProjectBundle,
} from "../bundleClient.ts";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import { basenameOf } from "../editor/project/texRootResolver.ts";
import { isTauriRuntime } from "../fsClient.ts";
import { getUiDirection, UI_TRANSLATIONS, type UiLang } from "../i18n/index.ts";
import { formatBytesCompact } from "./logFilter.ts";

export interface ExportBundleModalProps {
  masterTexPath: string;
  uiLang: UiLang;
  onStatus: (msg: string) => void;
  onClose: () => void;
}

export const ExportBundleModal: React.FC<ExportBundleModalProps> = memo(
  ({ masterTexPath, uiLang, onStatus, onClose }) => {
    const t = UI_TRANSLATIONS[uiLang];
    const dir = getUiDirection(uiLang);
    const inTauri = isTauriRuntime();

    const [preset, setPreset] = useState<BundlePreset>("overleaf");
    const [preview, setPreview] = useState<BundlePreview | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
      if (!inTauri || !masterTexPath) {
        setPreview(null);
        return;
      }
      let cancelled = false;
      setIsLoading(true);
      setErrorMsg(null);
      void previewProjectBundle({ masterTexPath, preset })
        .then((res) => {
          if (!cancelled) setPreview(res);
        })
        .catch((err) => {
          if (!cancelled) setErrorMsg(String(err));
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [inTauri, masterTexPath, preset]);

    const handleDownload = async () => {
      if (!inTauri || !masterTexPath || isExporting) return;
      setIsExporting(true);
      setErrorMsg(null);
      try {
        const bytes = await exportProjectZipBytes({ masterTexPath, preset });
        const blob = new Blob([bytes.buffer as ArrayBuffer], {
          type: "application/zip",
        });
        const url = URL.createObjectURL(blob);
        const stem =
          basenameOf(masterTexPath).replace(/\.tex$/i, "") || "wathiqa-project";
        const fileName = `${stem}-${preset}.zip`;
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        onStatus(
          `${t.exportZipSuccessStatus} : ${fileName} (${formatBytesCompact(bytes.byteLength)})`,
        );
        onClose();
      } catch (err) {
        setErrorMsg(String(err));
      } finally {
        setIsExporting(false);
      }
    };

    return (
      <ModalDialogShell
        title={t.exportZipModalTitle}
        subtitle={t.exportZipModalSubtitle}
        closeLabel={t.close}
        size="md"
        dir={dir}
        lang={uiLang}
        onClose={onClose}
        footerStart={
          preview ? (
            <span className="wq-cleanaux-total" dir="ltr">
              {preview.files.length} · {formatBytesCompact(preview.totalBytes)}
            </span>
          ) : null
        }
        footerEnd={
          <>
            <button type="button" className="wq-btn" onClick={onClose}>
              {t.tabCancel}
            </button>
            <button
              type="button"
              className="wq-btn wq-btn-primary"
              disabled={!inTauri || !masterTexPath || !preview || isExporting}
              onClick={() => void handleDownload()}
            >
              {t.exportZipDownloadBtn}
            </button>
          </>
        }
      >
        {!inTauri ? (
          <div className="wq-projsearch-notice">{t.exportZipBrowserNotice}</div>
        ) : !masterTexPath ? (
          <div className="wq-projsearch-notice">{t.exportZipNoSavedFile}</div>
        ) : (
          <div className="wq-bundle-body">
            <div className="wq-diag-filter-chips" role="group">
              <button
                type="button"
                aria-pressed={preset === "overleaf"}
                className={`wq-btn-inline ${preset === "overleaf" ? "active" : ""}`}
                onClick={() => setPreset("overleaf")}
              >
                {t.exportZipPresetOverleaf}
              </button>
              <button
                type="button"
                aria-pressed={preset === "arxiv"}
                className={`wq-btn-inline ${preset === "arxiv" ? "active" : ""}`}
                onClick={() => setPreset("arxiv")}
              >
                {t.exportZipPresetArxiv}
              </button>
            </div>

            {errorMsg && (
              <div className="wq-history-error" role="alert">
                {errorMsg}
              </div>
            )}

            {preview && preview.warnings.length > 0 && (
              <div className="wq-bundle-warnings" role="status">
                <strong>{t.exportZipWarningsTitle}</strong>
                <ul>
                  {preview.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {isLoading ? (
              <div className="wq-history-empty">…</div>
            ) : preview ? (
              <ul className="wq-cleanaux-list">
                {preview.files.map((item) => (
                  <li key={item.relativePath} className="wq-cleanaux-item">
                    <span className="wq-cleanaux-name" dir="ltr">
                      <span className="wq-bundle-kind">{item.kind}</span>{" "}
                      {item.relativePath}
                    </span>
                    <span className="wq-cleanaux-size" dir="ltr">
                      {formatBytesCompact(item.sizeBytes)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </ModalDialogShell>
    );
  },
);
