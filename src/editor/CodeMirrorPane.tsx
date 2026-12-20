import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  foldAll,
  foldGutter,
  foldKeymap,
  unfoldAll,
} from "@codemirror/language";
import {
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
} from "@codemirror/search";
import { wathiqaLatexExtensions } from "./latexLanguage.ts";
import {
  type LatexCompletionProviderData,
  wathiqaLatexAutocompleteExtensions,
} from "./intellisense/latexCompletionExtension.ts";
import { detectLatexLineDirection, type TextDirection } from "./rtlLineDirection.ts";
import { getEditorPhrases, type UiLang } from "../i18n/translations.ts";
import {
  type EditorMode,
  wathiqaVisualModeExtension,
} from "./visual/visualModeExtension.ts";

export interface CursorStatus {
  line: number;
  column: number;
  direction: TextDirection;
}

export interface CodeMirrorHandle {
  openSearch: () => void;
  foldAllBlocks: () => void;
  unfoldAllBlocks: () => void;
  jumpToLine: (lineNumber: number, flashHighlight?: boolean) => void;
  insertBlockAtCursor: (latexBlock: string) => void;
}

interface CodeMirrorPaneProps {
  docSessionId: number;
  value: string;
  mode: EditorMode;
  uiLang?: UiLang;
  completionData?: Omit<LatexCompletionProviderData, "uiLang">;
  onChange: (nextContent: string) => void;
  onCursorChange: (cursor: CursorStatus) => void;
  onForwardSync?: () => void;
}

const setSynctexFlashLine = StateEffect.define<number | null>();
const synctexFlashDeco = Decoration.line({ class: "cm-synctex-flash" });

const synctexFlashField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    let next = decos.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setSynctexFlashLine)) {
        if (effect.value === null) {
          next = Decoration.none;
        } else {
          const clamped = Math.max(1, Math.min(effect.value, tr.state.doc.lines));
          const lineObj = tr.state.doc.line(clamped);
          const builder = new RangeSetBuilder<Decoration>();
          builder.add(lineObj.from, lineObj.from, synctexFlashDeco);
          next = builder.finish();
        }
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const CodeMirrorPane = forwardRef<CodeMirrorHandle, CodeMirrorPaneProps>(
  function CodeMirrorPane(
    {
      docSessionId,
      value,
      mode,
      uiLang = "fr",
      completionData,
      onChange,
      onCursorChange,
      onForwardSync,
    },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const visualCompartmentRef = useRef<Compartment>(new Compartment());
    const phrasesCompartmentRef = useRef<Compartment>(new Compartment());
    const flashTimerRef = useRef<number | null>(null);
    const onChangeRef = useRef(onChange);
    const onCursorRef = useRef(onCursorChange);
    const onForwardSyncRef = useRef(onForwardSync);
    const initialValueRef = useRef(value);
    const initialModeRef = useRef<EditorMode>(mode);
    const initialLangRef = useRef<UiLang>(uiLang);
    const uiLangRef = useRef<UiLang>(uiLang);
    const completionDataRef = useRef(completionData);

    onChangeRef.current = onChange;
    onCursorRef.current = onCursorChange;
    onForwardSyncRef.current = onForwardSync;
    initialValueRef.current = value;
    initialModeRef.current = mode;
    initialLangRef.current = uiLang;
    uiLangRef.current = uiLang;
    completionDataRef.current = completionData;

    useImperativeHandle(ref, () => ({
      openSearch() {
        const view = viewRef.current;
        if (view) {
          view.focus();
          openSearchPanel(view);
        }
      },
      foldAllBlocks() {
        const view = viewRef.current;
        if (view) {
          foldAll(view);
        }
      },
      unfoldAllBlocks() {
        const view = viewRef.current;
        if (view) {
          unfoldAll(view);
        }
      },
      jumpToLine(lineNumber: number, flashHighlight = true) {
        const view = viewRef.current;
        if (!view) {
          return;
        }
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);

        view.dispatch({
          selection: { anchor: line.from, head: line.to },
          effects: [
            EditorView.scrollIntoView(line.from, { y: "center" }),
            ...(flashHighlight ? [setSynctexFlashLine.of(clamped)] : []),
          ],
        });
        view.focus();

        if (flashHighlight) {
          if (flashTimerRef.current !== null) {
            window.clearTimeout(flashTimerRef.current);
          }
          flashTimerRef.current = window.setTimeout(() => {
            if (viewRef.current) {
              viewRef.current.dispatch({
                effects: setSynctexFlashLine.of(null),
              });
            }
          }, 1800);
        }
      },
      insertBlockAtCursor(latexBlock: string) {
        const view = viewRef.current;
        if (!view) {
          return;
        }
        const pos = view.state.selection.main.head;
        const line = view.state.doc.lineAt(pos);
        const prefix = line.text.trim().length > 0 ? "\n\n" : "\n";
        const insertText = `${prefix}${latexBlock}`;
        const insertAt = line.to;
        view.dispatch({
          changes: { from: insertAt, to: insertAt, insert: insertText },
          selection: { anchor: insertAt + insertText.length },
          effects: EditorView.scrollIntoView(insertAt + insertText.length, {
            y: "center",
          }),
        });
        view.focus();
      },
    }));

    useEffect(() => {
      const parent = hostRef.current;
      if (!parent) {
        return;
      }

      const state = EditorState.create({
        doc: initialValueRef.current,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          history(),
          bracketMatching(),
          foldGutter({
            openText: "▾",
            closedText: "▸",
          }),
          search({ top: true }),
          highlightSelectionMatches(),
          EditorView.lineWrapping,
          synctexFlashField,
          ...wathiqaLatexExtensions(),
          ...wathiqaLatexAutocompleteExtensions(() => ({
            uiLang: uiLangRef.current,
            localPackages: completionDataRef.current?.localPackages ?? [],
            localClasses: completionDataRef.current?.localClasses ?? [],
            bibEntries: completionDataRef.current?.bibEntries ?? [],
            projectImages: completionDataRef.current?.projectImages ?? [],
            projectTexFiles: completionDataRef.current?.projectTexFiles ?? [],
          })),
          phrasesCompartmentRef.current.of(
            EditorState.phrases.of(getEditorPhrases(initialLangRef.current)),
          ),
          visualCompartmentRef.current.of(
            initialModeRef.current === "visual" ? wathiqaVisualModeExtension() : [],
          ),
          keymap.of([
            {
              key: "Mod-/",
              run: (view) => {
                const { doc, selection } = view.state;
                const startLine = doc.lineAt(selection.main.from).number;
                const endLine = doc.lineAt(selection.main.to).number;
                const lines = [];
                for (let n = startLine; n <= endLine; n++) {
                  lines.push(doc.line(n));
                }
                const allCommented = lines.every((l) => /^\s*%/.test(l.text));
                const changes = lines.map((l) => {
                  if (allCommented) {
                    const m = /^(\s*)%\s?/.exec(l.text);
                    const len = m ? m[0].length : 0;
                    const keepIndent = m ? m[1]!.length : 0;
                    return {
                      from: l.from + keepIndent,
                      to: l.from + len,
                      insert: "",
                    };
                  }
                  return { from: l.from, to: l.from, insert: "% " };
                });
                view.dispatch({ changes });
                return true;
              },
            },
            {
              key: "F7",
              run: () => {
                onForwardSyncRef.current?.();
                return true;
              },
            },
            {
              key: "Mod-Shift-j",
              run: () => {
                onForwardSyncRef.current?.();
                return true;
              },
            },
            ...searchKeymap,
            ...foldKeymap,
            ...historyKeymap,
            ...defaultKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current(update.state.doc.toString());
            }
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const lineObj = update.state.doc.lineAt(head);
              onCursorRef.current({
                line: lineObj.number,
                column: head - lineObj.from + 1,
                direction: detectLatexLineDirection(lineObj.text),
              });
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent,
      });
      viewRef.current = view;

      const firstLine = view.state.doc.line(1);
      onCursorRef.current({
        line: 1,
        column: 1,
        direction: detectLatexLineDirection(firstLine.text),
      });

      return () => {
        if (flashTimerRef.current !== null) {
          window.clearTimeout(flashTimerRef.current);
          flashTimerRef.current = null;
        }
        view.destroy();
        viewRef.current = null;
      };
    }, [docSessionId]);

    useEffect(() => {
      const view = viewRef.current;
      if (!view) {
        return;
      }
      view.dispatch({
        effects: phrasesCompartmentRef.current.reconfigure(
          EditorState.phrases.of(getEditorPhrases(uiLang)),
        ),
      });
    }, [uiLang]);

    useEffect(() => {
      const view = viewRef.current;
      if (!view) {
        return;
      }
      // Bascule purement visuelle via Compartment : aucune modification du texte source
      view.dispatch({
        effects: visualCompartmentRef.current.reconfigure(
          mode === "visual" ? wathiqaVisualModeExtension() : [],
        ),
      });
    }, [mode]);

    useEffect(() => {
      const view = viewRef.current;
      if (!view) {
        return;
      }
      const currentText = view.state.doc.toString();
      if (currentText !== value) {
        view.dispatch({
          changes: { from: 0, to: currentText.length, insert: value },
        });
      }
    }, [value]);

    return <div ref={hostRef} dir="ltr" className="wq-cm-host" />;
  },
);
