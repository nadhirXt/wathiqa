import { useEffect, useMemo, useState } from "react";
import {
  getPaperDimensionsMm,
  type VisualImageElement,
  type VisualPageSpec,
} from "../../packages/transpilers/index.ts";
import {
  resolveProjectImagePreview,
  type ResolvedVisualImagePreview,
} from "../imagePreviewHelper.ts";

export interface VisualPageMiniatureProps {
  spec: VisualPageSpec;
  projectTexPath: string | null;
  widthPx?: number;
}

const PT_TO_MM = 0.352778;

export function VisualPageMiniature({
  spec,
  projectTexPath,
  widthPx = 156,
}: VisualPageMiniatureProps) {
  const paper = useMemo(
    () => getPaperDimensionsMm(spec.paperFormat),
    [spec.paperFormat],
  );
  const scale = widthPx / paper.widthMm;
  const heightPx = Math.round(paper.heightMm * scale);

  const [previews, setPreviews] = useState<Record<string, ResolvedVisualImagePreview>>({});

  const imgSig = useMemo(
    () =>
      spec.elements
        .filter((el): el is VisualImageElement => el.type === "image" && Boolean(el.src.trim()))
        .map((el) => `${el.id}:${el.src.trim()}`)
        .join("|"),
    [spec.elements],
  );

  useEffect(() => {
    let cancelled = false;
    const revokes: Array<() => void> = [];
    const imgs = spec.elements.filter(
      (el): el is VisualImageElement => el.type === "image" && Boolean(el.src.trim()),
    );
    const srcs = Array.from(new Set(imgs.map((e) => e.src.trim())));
    if (srcs.length === 0) {
      setPreviews({});
      return;
    }

    void Promise.all(
      srcs.map(async (src) => {
        const pv = await resolveProjectImagePreview(projectTexPath, src).catch(() => null);
        return { src, pv };
      }),
    ).then((results) => {
      if (cancelled) {
        for (const r of results) r.pv?.revoke?.();
        return;
      }
      const next: Record<string, ResolvedVisualImagePreview> = {};
      for (const r of results) {
        if (r.pv) {
          next[r.src] = r.pv;
          if (r.pv.revoke) revokes.push(r.pv.revoke);
        }
      }
      setPreviews(next);
    });

    return () => {
      cancelled = true;
      for (const fn of revokes) fn();
    };
  }, [projectTexPath, imgSig]);

  return (
    <div
      className="wq-vpage-miniature"
      style={{
        position: "relative",
        width: widthPx,
        height: heightPx,
        background: spec.backgroundColor || "#ffffff",
        border: "1px solid var(--border-light)",
        borderRadius: 4,
        overflow: "hidden",
        boxShadow: "0 2px 8px rgba(15, 23, 42, 0.12)",
        flexShrink: 0,
      }}
      aria-label={spec.name}
    >
      {spec.elements.map((el) => {
        const baseStyle: React.CSSProperties = {
          position: "absolute",
          left: el.xMm * scale,
          top: el.yMm * scale,
          width: Math.max(1, el.widthMm * scale),
          height: Math.max(1, el.heightMm * scale),
          boxSizing: "border-box",
          pointerEvents: "none",
        };

        if (el.type === "box") {
          return (
            <div
              key={el.id}
              style={{
                ...baseStyle,
                background: el.fillColor ?? "transparent",
                border:
                  el.borderColor && el.borderWidthPt > 0
                    ? `${Math.max(0.5, el.borderWidthPt * PT_TO_MM * scale)}px solid ${el.borderColor}`
                    : "none",
                borderRadius: (el.cornerRadiusMm ?? 0) * scale,
              }}
            />
          );
        }

        if (el.type === "line") {
          return (
            <div
              key={el.id}
              style={{
                ...baseStyle,
                background: el.color,
                height: Math.max(1, el.thicknessPt * PT_TO_MM * scale),
              }}
            />
          );
        }

        if (el.type === "image") {
          const pv = el.src ? previews[el.src.trim()] : undefined;
          return (
            <div
              key={el.id}
              style={{
                ...baseStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                borderRadius:
                  el.shape === "circle" ? "50%" : `${(el.cornerRadiusMm ?? 0) * scale}px`,
                background: pv?.url ? "transparent" : "rgba(59, 111, 217, 0.12)",
                border: pv?.url ? "none" : "1px dashed rgba(59, 111, 217, 0.45)",
              }}
            >
              {pv?.url ? (
                <img
                  src={pv.url}
                  alt={el.label ?? "Logo"}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: el.keepAspectRatio ? "contain" : "fill",
                    opacity: el.opacity ?? 1,
                  }}
                />
              ) : (
                <span style={{ fontSize: 6, color: "#3b6fd9" }}>Logo</span>
              )}
            </div>
          );
        }

        if (el.type === "text") {
          return (
            <div
              key={el.id}
              dir={el.direction}
              style={{
                ...baseStyle,
                color: el.color,
                fontSize: Math.max(4, el.fontSizePt * PT_TO_MM * scale),
                fontWeight: el.bold ? 700 : 400,
                fontStyle: el.italic ? "italic" : "normal",
                textAlign: el.align,
                lineHeight: 1.15,
                overflow: "hidden",
                whiteSpace: "pre-wrap",
                textTransform: el.uppercase ? "uppercase" : "none",
              }}
            >
              {el.content}
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
