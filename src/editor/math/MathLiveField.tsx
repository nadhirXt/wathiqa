import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { MathfieldElement } from "mathlive";
import { registerActiveMathInput, unregisterActiveMathInput } from "./activeMathInput.ts";
import { normalizeMathLiveLatex } from "./mathEquationModel.ts";

let mathLiveLoadPromise: Promise<void> | null = null;

/**
 * Charge MathLive et ses polices locales 100 % hors ligne (aucun appel CDN).
 */
export function ensureOfflineMathLiveLoaded(): Promise<void> {
  if (!mathLiveLoadPromise) {
    mathLiveLoadPromise = (async () => {
      await import("mathlive/fonts.css");
      const ml = await import("mathlive");
      // 100 % hors ligne : les polices sont embarquées par Vite via mathlive/fonts.css
      // et aucun son distant n'est chargé.
      if (ml.MathfieldElement) {
        ml.MathfieldElement.fontsDirectory = null;
        ml.MathfieldElement.soundsDirectory = null;
      }
    })();
  }
  return mathLiveLoadPromise;
}

export interface MathLiveFieldHandle {
  focus: () => void;
  insert: (latex: string) => void;
  toggleVirtualKeyboard: () => void;
  getLatex: () => string;
}

export interface MathLiveFieldProps {
  value: string;
  onChange: (latex: string) => void;
  onSubmit?: () => void;
  onEscape?: () => void;
  placeholder?: string;
  inline?: boolean;
  autoFocus?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Enregistre ce champ comme cible active de la palette MathSymbolsPanel */
  registerAsActiveMathTarget?: boolean;
}

export const MathLiveField = forwardRef<MathLiveFieldHandle, MathLiveFieldProps>(
  function MathLiveField(
    {
      value,
      onChange,
      onSubmit,
      onEscape,
      placeholder,
      inline = false,
      autoFocus = false,
      className = "",
      ariaLabel,
      registerAsActiveMathTarget = true,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const mfRef = useRef<MathfieldElement | null>(null);
    const lastEmittedRef = useRef<string>(value);
    const [ready, setReady] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;
    const onSubmitRef = useRef(onSubmit);
    onSubmitRef.current = onSubmit;
    const onEscapeRef = useRef(onEscape);
    onEscapeRef.current = onEscape;

    useEffect(() => {
      let cancelled = false;
      ensureOfflineMathLiveLoaded()
        .then(() => {
          if (cancelled || !hostRef.current) return;
          const mf = document.createElement("math-field") as MathfieldElement;
          mf.className = inline
            ? "wq-mathlive-el is-inline"
            : "wq-mathlive-el is-display";
          mf.setAttribute("dir", "ltr");
          if (ariaLabel) {
            mf.setAttribute("aria-label", ariaLabel);
          }
          if (placeholder) {
            mf.setAttribute("placeholder", placeholder);
          }
          // Configuration ergonomique débutant & hors ligne
          mf.mathVirtualKeyboardPolicy = "manual";
          mf.smartFence = true;
          mf.smartSuperscript = true;
          mf.inlineShortcuts = {
            ...(mf.inlineShortcuts ?? {}),
            RR: "\\mathbb{R}",
            NN: "\\mathbb{N}",
            ZZ: "\\mathbb{Z}",
            QQ: "\\mathbb{Q}",
            CC: "\\mathbb{C}",
            inf: "\\infty",
            "=>": "\\Rightarrow",
            "<=>": "\\Leftrightarrow",
            "!=": "\\neq",
            "<=": "\\leq",
            ">=": "\\geq",
            "+-": "\\pm",
          };
          mf.value = value;
          lastEmittedRef.current = value;

          const handleInput = () => {
            const raw = mf.getValue("latex-without-placeholders") || mf.value || "";
            const norm = normalizeMathLiveLatex(raw);
            lastEmittedRef.current = norm;
            onChangeRef.current(norm);
          };

          const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onEscapeRef.current?.();
              return;
            }
            if (
              (e.key === "Enter" && (e.ctrlKey || e.metaKey)) ||
              (inline && e.key === "Enter" && !e.shiftKey)
            ) {
              e.preventDefault();
              e.stopPropagation();
              onSubmitRef.current?.();
            }
          };

          mf.addEventListener("input", handleInput);
          mf.addEventListener("keydown", handleKeyDown);

          hostRef.current.innerHTML = "";
          hostRef.current.appendChild(mf);
          mfRef.current = mf;
          setReady(true);

          if (autoFocus) {
            requestAnimationFrame(() => {
              mf.focus();
            });
          }

          return () => {
            mf.removeEventListener("input", handleInput);
            mf.removeEventListener("keydown", handleKeyDown);
          };
        })
        .catch((err) => {
          if (!cancelled) {
            setLoadError(err instanceof Error ? err.message : String(err));
          }
        });

      return () => {
        cancelled = true;
        if (mfRef.current) {
          mfRef.current.remove();
          mfRef.current = null;
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inline]);

    // Synchronisation externe -> MathLive (évite les sauts de curseur pendant la frappe)
    useEffect(() => {
      const mf = mfRef.current;
      if (!mf || !ready) return;
      if (value === lastEmittedRef.current) return;
      if (typeof document !== "undefined" && document.activeElement === mf) return;
      const current = normalizeMathLiveLatex(
        mf.getValue("latex-without-placeholders") || mf.value || "",
      );
      if (current !== value) {
        lastEmittedRef.current = value;
        mf.setValue(value, { silenceNotifications: true });
      }
    }, [value, ready]);

    // Enregistrement pour la palette de symboles mathématiques
    useEffect(() => {
      if (!registerAsActiveMathTarget || !ready) return;
      const handle = {
        insertLatex: (latex: string) => {
          const mf = mfRef.current;
          if (!mf) return;
          mf.focus();
          mf.insert(latex, { insertionMode: "replaceSelection", focus: true });
          const next = normalizeMathLiveLatex(
            mf.getValue("latex-without-placeholders") || mf.value || "",
          );
          onChangeRef.current(next);
        },
      };
      registerActiveMathInput(handle);
      return () => unregisterActiveMathInput(handle);
    }, [registerAsActiveMathTarget, ready]);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => {
          mfRef.current?.focus();
        },
        insert: (latex: string) => {
          const mf = mfRef.current;
          if (!mf) return;
          mf.focus();
          mf.insert(latex, { insertionMode: "replaceSelection", focus: true });
          const next = normalizeMathLiveLatex(
            mf.getValue("latex-without-placeholders") || mf.value || "",
          );
          onChangeRef.current(next);
        },
        toggleVirtualKeyboard: () => {
          const mf = mfRef.current;
          if (!mf) return;
          mf.focus();
          if (typeof window !== "undefined" && window.mathVirtualKeyboard) {
            if (window.mathVirtualKeyboard.visible) {
              window.mathVirtualKeyboard.hide();
            } else {
              window.mathVirtualKeyboard.show();
            }
          }
        },
        getLatex: () => {
          const mf = mfRef.current;
          if (!mf) return value;
          return normalizeMathLiveLatex(
            mf.getValue("latex-without-placeholders") || mf.value || "",
          );
        },
      }),
      [value],
    );

    if (loadError) {
      return (
        <input
          type="text"
          dir="ltr"
          className={`wq-vis-inline-input ${className}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
        />
      );
    }

    return (
      <div
        ref={hostRef}
        className={`wq-mathlive-host ${inline ? "is-inline" : "is-display"} ${ready ? "is-ready" : "is-loading"} ${className}`}
        dir="ltr"
      />
    );
  },
);
