import { type RefObject, useLayoutEffect, useState } from "react";

export interface ViewportPopoverPosition {
  top: number;
  left: number;
  maxHeight: number;
  dir: "ltr" | "rtl";
}

/**
 * Computes fixed viewport coordinates for a popover anchored to `triggerRef`,
 * clamping horizontally inside `[margin, innerWidth - width - margin]` in both
 * LTR and RTL, and flipping above the trigger if vertical space below is tight.
 */
export function useViewportPopover(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  options: { width: number; preferredHeight: number; margin?: number },
): ViewportPopoverPosition | null {
  const { width, preferredHeight, margin = 8 } = options;
  const [pos, setPos] = useState<ViewportPopoverPosition | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }

    const compute = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const effectiveW = Math.min(width, vw - margin * 2);

      const closestDirEl = trigger.closest<HTMLElement>("[dir]");
      const dir: "ltr" | "rtl" =
        closestDirEl?.getAttribute("dir") === "rtl" ||
        document.documentElement.dir === "rtl"
          ? "rtl"
          : "ltr";

      // In RTL align trailing edges (right edge of popover to right edge of trigger);
      // in LTR align leading edges (left edge of popover to left edge of trigger).
      let left = dir === "rtl" ? rect.right - effectiveW : rect.left;
      left = Math.max(margin, Math.min(left, vw - effectiveW - margin));

      const gap = 4;
      const spaceBelow = vh - rect.bottom - gap - margin;
      const spaceAbove = rect.top - gap - margin;
      const openAbove = spaceBelow < Math.min(preferredHeight, 220) && spaceAbove > spaceBelow;

      const availableH = Math.max(160, openAbove ? spaceAbove : spaceBelow);
      const actualH = Math.min(preferredHeight, availableH);
      const top = openAbove
        ? Math.max(margin, rect.top - gap - actualH)
        : Math.min(vh - actualH - margin, rect.bottom + gap);

      setPos({
        top: Math.round(top),
        left: Math.round(left),
        maxHeight: Math.round(availableH),
        dir,
      });
    };

    compute();
    window.addEventListener("resize", compute);
    window.addEventListener("scroll", compute, true);
    return () => {
      window.removeEventListener("resize", compute);
      window.removeEventListener("scroll", compute, true);
    };
  }, [margin, open, preferredHeight, triggerRef, width]);

  return pos;
}
