import React, { useEffect, useId, useRef } from "react";
import { IconClose } from "./UiIcons.tsx";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

export interface ModalDialogShellProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  headerExtra?: React.ReactNode;
  closeLabel: string;
  size?: "md" | "lg" | "xl";
  dir: "ltr" | "rtl";
  lang: string;
  onClose: () => void;
  footerStart?: React.ReactNode;
  footerEnd: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Unified accessible modal shell ("Encre & Papier").
 * Provides role="dialog", aria-modal="true", aria-labelledby,
 * Escape-to-close, backdrop click close, and keyboard focus-trap with restore.
 */
export const ModalDialogShell: React.FC<ModalDialogShellProps> = ({
  title,
  subtitle,
  icon,
  headerExtra,
  closeLabel,
  size = "md",
  dir,
  lang,
  onClose,
  footerStart,
  footerEnd,
  children,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const dialogEl = dialogRef.current;
    if (dialogEl) {
      const focusables = dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      const firstFocusable = focusables[0];
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        dialogEl.focus();
      }
    }

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (ev.key !== "Tab" || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null);

      if (focusables.length === 0) {
        ev.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;

      if (ev.shiftKey) {
        if (active === first || !dialogRef.current.contains(active)) {
          ev.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialogRef.current.contains(active)) {
        ev.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, []);

  return (
    <div
      className="wq-modal-backdrop"
      dir={dir}
      lang={lang}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`wq-modal-card is-${size}`}
      >
        <header className="wq-modal-header">
          <div className="wq-modal-title-group">
            {icon && <span className="wq-modal-title-icon">{icon}</span>}
            <div className="wq-modal-title-copy">
              <h2 id={titleId} className="wq-modal-title">
                {title}
              </h2>
              {subtitle && <p className="wq-modal-subtitle">{subtitle}</p>}
            </div>
            {headerExtra && <div className="wq-modal-header-extra">{headerExtra}</div>}
          </div>
          <button
            type="button"
            className="wq-modal-close-btn"
            onClick={onClose}
            aria-label={closeLabel}
            title={`${closeLabel} (Esc)`}
          >
            <IconClose size={15} />
          </button>
        </header>

        <div className="wq-modal-body">{children}</div>

        <footer className="wq-modal-footer">
          <div className="wq-modal-footer-start">{footerStart}</div>
          <div className="wq-modal-footer-end">{footerEnd}</div>
        </footer>
      </div>
    </div>
  );
};
