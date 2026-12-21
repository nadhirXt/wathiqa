import { useEffect, useMemo, useState } from "react";
import {
  type FigureAlignment,
  type ImageFigureSpec,
  suggestLabelFromImagePath,
  transpileFigureLatex,
} from "../../packages/transpilers/index.ts";
import { ModalDialogShell } from "../components/ModalDialogShell.tsx";
import { IconCheck, IconImage } from "../components/UiIcons.tsx";
import {
  type DirEntryItem,
  importProjectImage,
  isTauriRuntime,
  pickImageFiles,
} from "../fsClient.ts";
import { resolveProjectImagePreview } from "../imagePreviewHelper.ts";
import {
  getUiDirection,
  UI_TRANSLATIONS,
  type UiLang,
} from "../i18n/translations.ts";

interface ImageToolPanelProps {
  projectTexPath: string | null;
  isReadonlyCorpus: boolean;
  folderImages: DirEntryItem[];
  initialPaths: string[];
  uiLang?: UiLang;
  onInsertFigure: (latexBlock: string, requiredPackages: string[]) => void;
  onClose: () => void;
}

const PLACEMENT_OPTIONS = [
  { value: "H", label: "Fixe ici (défaut Word)" },
  { value: "htbp", label: "Placement automatique" },
  { value: "h!", label: "Ici en priorité" },
  { value: "t", label: "Haut de page" },
  { value: "b", label: "Bas de page" },
  { value: "p", label: "Page dédiée" },
];

export function ImageToolPanel({
  projectTexPath,
  isReadonlyCorpus,
  folderImages,
  initialPaths,
  uiLang = "fr",
  onInsertFigure,
  onClose,
}: ImageToolPanelProps) {
  const t = UI_TRANSLATIONS[uiLang];
  const dir = getUiDirection(uiLang);
  const [mode, setMode] = useState<"single" | "side_by_side">(
    initialPaths.length >= 2 ? "side_by_side" : "single",
  );
  const [copyToImagesDir, setCopyToImagesDir] = useState<boolean>(
    Boolean(projectTexPath && !isReadonlyCorpus),
  );

  // État Figure simple
  const [imagePath, setImagePath] = useState<string>(
    initialPaths[0] ?? "example-image-a",
  );
  const [widthPercent, setWidthPercent] = useState<number>(75);
  const [placement, setPlacement] = useState<string>("H");
  const [alignment, setAlignment] = useState<FigureAlignment>("center");
  const [caption, setCaption] = useState<string>("Légende de la figure.");
  const [label, setLabel] = useState<string>(
    suggestLabelFromImagePath(initialPaths[0] ?? "example-image-a"),
  );

  // État Côte à côte (subcaption)
  const [leftPath, setLeftPath] = useState<string>(
    initialPaths[0] ?? "example-image-a",
  );
  const [rightPath, setRightPath] = useState<string>(
    initialPaths[1] ?? "example-image-b",
  );
  const [leftWidthPct, setLeftWidthPct] = useState<number>(48);
  const [leftCaption, setLeftCaption] = useState<string>("Première vue.");
  const [rightCaption, setRightCaption] = useState<string>("Seconde vue.");
  const [leftLabel, setLeftLabel] = useState<string>("fig:gauche");
  const [rightLabel, setRightLabel] = useState<string>("fig:droite");

  useEffect(() => {
    if (initialPaths.length >= 2) {
      setMode("side_by_side");
      setLeftPath(initialPaths[0]!);
      setRightPath(initialPaths[1]!);
    } else if (initialPaths.length === 1) {
      setMode("single");
      setImagePath(initialPaths[0]!);
      setLabel(suggestLabelFromImagePath(initialPaths[0]!));
    }
  }, [initialPaths]);

  const currentSpec: ImageFigureSpec = useMemo(() => {
    if (mode === "single") {
      return {
        kind: "single",
        imagePath,
        widthFraction: widthPercent / 100,
        placement,
        alignment,
        caption,
        label,
      };
    }
    const rightPct = Math.min(48, 96 - leftWidthPct);
    return {
      kind: "side_by_side",
      placement,
      subAlignment: "b",
      left: {
        imagePath: leftPath,
        widthFraction: leftWidthPct / 100,
        caption: leftCaption,
        label: leftLabel,
      },
      right: {
        imagePath: rightPath,
        widthFraction: rightPct / 100,
        caption: rightCaption,
        label: rightLabel,
      },
      caption,
      label,
    };
  }, [
    alignment,
    caption,
    imagePath,
    label,
    leftCaption,
    leftLabel,
    leftPath,
    leftWidthPct,
    mode,
    placement,
    rightCaption,
    rightLabel,
    rightPath,
    widthPercent,
  ]);

  const transpiled = useMemo(
    () => transpileFigureLatex(currentSpec),
    [currentSpec],
  );

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    const active = mode === "single" ? imagePath : leftPath;
    if (!active || /^example-image/i.test(active)) {
      setPreviewUrl(null);
      return;
    }
    let alive = true;
    let revokeFn: (() => void) | undefined;
    void resolveProjectImagePreview(projectTexPath, active.replace(/\\/g, "/")).then((pv) => {
      if (!alive) {
        pv?.revoke?.();
        return;
      }
      revokeFn = pv?.revoke;
      setPreviewUrl(pv?.url ?? null);
    });
    return () => {
      alive = false;
      revokeFn?.();
    };
  }, [imagePath, leftPath, mode, projectTexPath]);

  const handleBrowseImage = (target: "single" | "left" | "right") => {
    if (!isTauriRuntime()) return;
    void pickImageFiles(null, false).then((paths) => {
      const p = paths[0];
      if (!p) return;
      if (target === "single") {
        setImagePath(p);
        setLabel(suggestLabelFromImagePath(p));
      } else if (target === "left") {
        setLeftPath(p);
      } else {
        setRightPath(p);
      }
    });
  };

  const resolveMaybeImport = async (raw: string): Promise<string> => {
    const trimmed = raw.trim();
    if (
      !isTauriRuntime() ||
      !trimmed ||
      /^example-image/i.test(trimmed) ||
      (!trimmed.startsWith("/") && !/^[A-Za-z]:\\/.test(trimmed))
    ) {
      return trimmed;
    }
    try {
      const imported = await importProjectImage({
        projectTexPath,
        sourceImagePath: trimmed,
        copyToImagesDir: copyToImagesDir && Boolean(projectTexPath && !isReadonlyCorpus),
      });
      return imported.latexPath;
    } catch {
      return trimmed;
    }
  };

  const handleInsert = async () => {
    if (mode === "single") {
      const finalImg = await resolveMaybeImport(imagePath);
      const out = transpileFigureLatex({
        ...currentSpec,
        kind: "single",
        imagePath: finalImg,
        widthFraction: widthPercent / 100,
        placement,
        alignment,
        caption,
        label,
      });
      onInsertFigure(out.latex, out.requiredPackages);
    } else {
      const [finalLeft, finalRight] = await Promise.all([
        resolveMaybeImport(leftPath),
        resolveMaybeImport(rightPath),
      ]);
      const rightPct = Math.min(48, 96 - leftWidthPct);
      const out = transpileFigureLatex({
        kind: "side_by_side",
        placement,
        subAlignment: "b",
        left: {
          imagePath: finalLeft,
          widthFraction: leftWidthPct / 100,
          caption: leftCaption,
          label: leftLabel,
        },
        right: {
          imagePath: finalRight,
          widthFraction: rightPct / 100,
          caption: rightCaption,
          label: rightLabel,
        },
        caption,
        label,
      });
      onInsertFigure(out.latex, out.requiredPackages);
    }
  };

  return (
    <ModalDialogShell
      title={t.imageModalTitle}
      icon={<IconImage size={15} />}
      closeLabel={t.close}
      size="md"
      dir={dir}
      lang={uiLang}
      onClose={onClose}
      headerExtra={
        <div className="wq-modal-segmented" role="tablist" aria-label={t.imageModalTitle}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "single"}
            className={`wq-modal-seg-tab${mode === "single" ? " is-active" : ""}`}
            onClick={() => setMode("single")}
          >
            {t.imageTabSingle}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "side_by_side"}
            className={`wq-modal-seg-tab${mode === "side_by_side" ? " is-active" : ""}`}
            onClick={() => setMode("side_by_side")}
          >
            {t.imageTabSideBySide}
          </button>
        </div>
      }
      footerStart={undefined}
      footerEnd={
        <>
          <button type="button" className="wq-modal-btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button
            type="button"
            className="wq-modal-btn is-primary"
            onClick={() => void handleInsert()}
          >
            <IconCheck size={14} />
            <span>{t.imageInsertBtn}</span>
          </button>
        </>
      }
    >
      {folderImages.length > 0 ? (
        <div className="wq-img-quick-row">
          <span>Images du dossier :</span>
          {folderImages.slice(0, 5).map((img) => (
            <button
              key={img.path}
              type="button"
              className="wq-modal-btn is-sm"
              onClick={() => {
                if (mode === "single") {
                  setImagePath(img.path);
                  setLabel(suggestLabelFromImagePath(img.name));
                } else {
                  setLeftPath(img.path);
                }
              }}
            >
              {img.name}
            </button>
          ))}
        </div>
      ) : (
        <div className="wq-modal-empty">
          Aucune image locale détectée dans le dossier du projet. Glissez-déposez un fichier ou indiquez son chemin ci-dessous.
        </div>
      )}

      {mode === "single" ? (
        <div className="wq-img-grid">
          <label>
            Fichier image
            <div style={{ display: "flex", gap: 6 }}>
              <input
                type="text"
                dir="ltr"
                style={{ flex: 1 }}
                value={imagePath}
                onChange={(e) => {
                  setImagePath(e.target.value);
                  setLabel(suggestLabelFromImagePath(e.target.value));
                }}
                placeholder="Choisir une image…"
              />
              {isTauriRuntime() && (
                <button
                  type="button"
                  className="wq-modal-btn is-sm is-primary"
                  onClick={() => handleBrowseImage("single")}
                >
                  Parcourir…
                </button>
              )}
            </div>
          </label>

          {previewUrl && (
            <div style={{ gridColumn: "1 / -1", textAlign: "center" }}>
              <img
                src={previewUrl}
                alt={caption || imagePath}
                style={{ maxHeight: 140, maxWidth: "100%", borderRadius: 6, objectFit: "contain" }}
              />
            </div>
          )}

          <label>
            <span>
              Largeur : <strong>{widthPercent} %</strong>
            </span>
            <input
              type="range"
              min={15}
              max={100}
              step={5}
              value={widthPercent}
              onChange={(e) => setWidthPercent(Number(e.target.value))}
            />
          </label>

          <label>
            Alignement
            <select
              value={alignment}
              onChange={(e) => setAlignment(e.target.value as FigureAlignment)}
            >
              <option value="center">Centré</option>
              <option value="left">Gauche</option>
              <option value="right">Droite</option>
            </select>
          </label>
        </div>
      ) : (
        <div className="wq-img-grid">
          <label>
            Image gauche
            <input
              type="text"
              dir="ltr"
              value={leftPath}
              onChange={(e) => setLeftPath(e.target.value)}
            />
          </label>
          <label>
            Sous-légende gauche
            <input
              type="text"
              value={leftCaption}
              onChange={(e) => setLeftCaption(e.target.value)}
            />
          </label>
          <label>
            Image droite
            <input
              type="text"
              dir="ltr"
              value={rightPath}
              onChange={(e) => setRightPath(e.target.value)}
            />
          </label>
          <label>
            Sous-légende droite
            <input
              type="text"
              value={rightCaption}
              onChange={(e) => setRightCaption(e.target.value)}
            />
          </label>
          <label>
            Répartition gauche / droite : <strong>{leftWidthPct} %</strong> /{" "}
            <strong>{Math.min(48, 96 - leftWidthPct)} %</strong>
            <input
              type="range"
              min={25}
              max={70}
              step={2}
              value={leftWidthPct}
              onChange={(e) => setLeftWidthPct(Number(e.target.value))}
            />
          </label>
        </div>
      )}

      <div className="wq-img-grid">
        <label>
          Position
          <select
            value={placement}
            onChange={(e) => setPlacement(e.target.value)}
          >
            {PLACEMENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          Légende
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
        </label>

        <label>
          Référence (optionnelle)
          <input
            type="text"
            dir="ltr"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>
      </div>

      {projectTexPath && !isReadonlyCorpus && (
        <label className="wq-img-checkbox">
          <input
            type="checkbox"
            checked={copyToImagesDir}
            onChange={(e) => setCopyToImagesDir(e.target.checked)}
          />
          <span>{t.imageCopyOpt}</span>
        </label>
      )}
    </ModalDialogShell>
  );
}
