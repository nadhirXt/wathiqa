import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { EditorState } from "@codemirror/state";
import {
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
import { detectLatexLineDirection, type TextDirection } from "./rtlLineDirection.ts";

export interface CursorStatus {
  line: number;
  column: number;
  direction: TextDirection;
}

export interface CodeMirrorHandle {
  openSearch: () => void;
  foldAllBlocks: () => void;
  unfoldAllBlocks: () => void;
  jumpToLine: (lineNumber: number) => void;
}

interface CodeMirrorPaneProps {
  /** Identifiant de session du document (change à l'ouverture d'un autre fichier pour réinitialiser l'historique). */
  docSessionId: number;
  value: string;
  onChange: (nextContent: string) => void;
  onCursorChange: (cursor: CursorStatus) => void;
}

export const CodeMirrorPane = forwardRef<CodeMirrorHandle, CodeMirrorPaneProps>(
  function CodeMirrorPane(
    { docSessionId, value, onChange, onCursorChange },
    ref,
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const onCursorRef = useRef(onCursorChange);
    const initialValueRef = useRef(value);

    onChangeRef.current = onChange;
    onCursorRef.current = onCursorChange;
    initialValueRef.current = value;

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
      jumpToLine(lineNumber: number) {
        const view = viewRef.current;
        if (!view) {
          return;
        }
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: "center" }),
        });
        view.focus();
      },
    }));

    // Crée / recrée un état propre (et un historique d'annulation neuf) à chaque nouveau fichier ouvert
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
          ...wathiqaLatexExtensions(),
          keymap.of([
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
        view.destroy();
        viewRef.current = null;
      };
    }, [docSessionId]);

    // Synchronise uniquement si `value` est modifiée de l'extérieur hors saisie utilisateur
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

    return <div ref={hostRef} className="wq-cm-host" />;
  },
);
