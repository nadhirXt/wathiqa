import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  completionStatus,
  snippet,
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { type Extension, Prec } from "@codemirror/state";
import { EditorView, keymap, type KeyBinding } from "@codemirror/view";
import type { UiLang } from "../../i18n/translations.ts";
import type { BibEntrySummary } from "../../texEnvClient.ts";
import {
  detectCompletionContext,
  extractDocumentLatexContext,
  findNearestUnclosedEnvironment,
  stripUnescapedComment,
} from "./documentContext.ts";
import {
  COMMON_DOCUMENT_CLASSES,
  COMMON_PACKAGES_FALLBACK,
  getLocalizedDesc,
  LATEX_COMMANDS,
  LATEX_ENVIRONMENTS,
  type LatexEnvEntry,
} from "./latexCatalog.ts";

export interface LatexCompletionProviderData {
  uiLang: UiLang;
  localPackages: readonly string[];
  localClasses: readonly string[];
  bibEntries: readonly BibEntrySummary[];
  projectImages: readonly string[];
  projectTexFiles: readonly string[];
}

const VALID_IDENTIFIER_RE = /^[A-Za-z0-9._-]*$/;
const VALID_PATH_KEY_RE = /^[^}\s{]*$/;
const MAX_PACKAGE_RESULTS = 80;

function rankStringCompletions(
  candidates: readonly string[],
  priorityPool: readonly string[],
  query: string,
  opts: {
    type: string;
    detailText: string;
    maxCount: number;
    suffixIfComplete?: string;
  },
): { options: Completion[]; isTruncated: boolean } {
  const q = query.trim().toLowerCase();
  const seen = new Set<string>();
  const prefixMatches: Completion[] = [];
  const subMatches: Completion[] = [];

  const pushCandidate = (raw: string, baseBoost: number) => {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) {
      return;
    }
    seen.add(clean);
    const lower = clean.toLowerCase();
    if (!q || lower.startsWith(q)) {
      prefixMatches.push({
        label: clean,
        type: opts.type,
        detail: opts.detailText,
        boost: baseBoost + 20,
      });
    } else if (lower.includes(q)) {
      subMatches.push({
        label: clean,
        type: opts.type,
        detail: opts.detailText,
        boost: baseBoost,
      });
    }
  };

  for (const p of priorityPool) {
    pushCandidate(p, 10);
  }
  for (const item of candidates) {
    pushCandidate(item, 0);
  }

  const all = [...prefixMatches, ...subMatches];
  return {
    options: all.slice(0, opts.maxCount),
    isTruncated: all.length > opts.maxCount,
  };
}

function buildBeginEnvCompletion(env: LatexEnvEntry, uiLang: UiLang): Completion {
  const indentedBody = env.bodySnippet
    .split("\n")
    .map((line) => (line.length > 0 ? `\t${line}` : line))
    .join("\n");
  const template = `${env.name}}\n${indentedBody}\n\\end{${env.name}}`;

  return {
    label: env.name,
    type: "namespace",
    detail: env.pkg ?? "LaTeX",
    info: getLocalizedDesc(env, uiLang),
    apply(view, completion, from, to) {
      const nextChar = view.state.doc.sliceString(to, to + 1);
      const replaceTo = nextChar === "}" ? to + 1 : to;
      snippet(template)(view, completion, from, replaceTo);
    },
  };
}

function buildEndEnvCompletion(
  envName: string,
  detail: string,
  boost = 0,
): Completion {
  return {
    label: envName,
    type: "namespace",
    detail,
    boost,
    apply(view, _completion, from, to) {
      const nextChar = view.state.doc.sliceString(to, to + 1);
      const replaceTo = nextChar === "}" ? to + 1 : to;
      const insert = `${envName}}`;
      view.dispatch({
        changes: { from, to: replaceTo, insert },
        selection: { anchor: from + insert.length },
      });
    },
  };
}

/**
 * Source de complétion CodeMirror 6 unifiée pour LaTeX :
 * commandes `\`, paquets locaux (`\usepackage`), classes (`\documentclass`),
 * environnements (`\begin`/`\end`), références (`\ref`), citations `.bib` (`\cite`),
 * images (`\includegraphics`), inclusions (`\input`) et macros `\newcommand`.
 */
export function createLatexCompletionSource(
  getData: () => LatexCompletionProviderData,
): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const line = context.state.doc.lineAt(context.pos);
    const lineBefore = line.text.slice(0, context.pos - line.from);
    const trigger = detectCompletionContext(lineBefore, line.from);
    if (!trigger) {
      return null;
    }

    const data = getData();
    const docText = context.state.doc.toString();

    if (trigger.kind === "usepackage") {
      const { options, isTruncated } = rankStringCompletions(
        data.localPackages,
        COMMON_PACKAGES_FALLBACK,
        trigger.query,
        {
          type: "module",
          detailText: ".sty",
          maxCount: MAX_PACKAGE_RESULTS,
        },
      );
      if (options.length === 0 && !context.explicit) {
        return null;
      }
      return {
        from: trigger.from,
        options,
        ...(isTruncated ? {} : { validFor: VALID_IDENTIFIER_RE }),
      };
    }

    if (trigger.kind === "documentclass") {
      const { options, isTruncated } = rankStringCompletions(
        data.localClasses,
        COMMON_DOCUMENT_CLASSES,
        trigger.query,
        {
          type: "class",
          detailText: ".cls",
          maxCount: MAX_PACKAGE_RESULTS,
        },
      );
      return {
        from: trigger.from,
        options,
        ...(isTruncated ? {} : { validFor: VALID_IDENTIFIER_RE }),
      };
    }

    const docCtx = extractDocumentLatexContext(docText);

    if (trigger.kind === "environment") {
      if (trigger.tag === "begin") {
        const options: Completion[] = LATEX_ENVIRONMENTS.map((env) =>
          buildBeginEnvCompletion(env, data.uiLang),
        );
        const builtInNames = new Set(LATEX_ENVIRONMENTS.map((e) => e.name));
        for (const customEnv of docCtx.customEnvironments) {
          if (!builtInNames.has(customEnv)) {
            options.push(
              buildBeginEnvCompletion(
                {
                  name: customEnv,
                  bodySnippet: "${1}",
                  descFr: "Environnement personnalisé",
                  descEn: "Custom environment",
                  descAr: "بيئة مخصّصة في المستند",
                },
                data.uiLang,
              ),
            );
          }
        }
        return {
          from: trigger.from,
          options,
          validFor: /^[A-Za-z0-9*._-]*$/,
        };
      }

      const nearestOpen = findNearestUnclosedEnvironment(
        context.state.doc.sliceString(0, trigger.from),
      );
      const seenEnvs = new Set<string>();
      const endOptions: Completion[] = [];

      if (nearestOpen) {
        seenEnvs.add(nearestOpen);
        endOptions.push(
          buildEndEnvCompletion(
            nearestOpen,
            data.uiLang === "ar"
              ? "الأقرب المفتوح"
              : data.uiLang === "en"
                ? "nearest open"
                : "ouvert le plus proche",
            99,
          ),
        );
      }
      for (const customEnv of docCtx.customEnvironments) {
        if (!seenEnvs.has(customEnv)) {
          seenEnvs.add(customEnv);
          endOptions.push(buildEndEnvCompletion(customEnv, "custom", 20));
        }
      }
      for (const env of LATEX_ENVIRONMENTS) {
        if (!seenEnvs.has(env.name)) {
          seenEnvs.add(env.name);
          endOptions.push(buildEndEnvCompletion(env.name, env.pkg ?? "LaTeX", 0));
        }
      }

      return {
        from: trigger.from,
        options: endOptions,
        validFor: /^[A-Za-z0-9*._-]*$/,
      };
    }

    if (trigger.kind === "ref") {
      const options: Completion[] = docCtx.labels.map((lbl) => ({
        label: lbl.name,
        type: "variable",
        detail: `L${lbl.line}`,
        ...(lbl.context ? { info: lbl.context } : {}),
      }));
      return {
        from: trigger.from,
        options,
        validFor: VALID_PATH_KEY_RE,
      };
    }

    if (trigger.kind === "cite") {
      const options: Completion[] = [];
      const seenKeys = new Set<string>();

      for (const bib of data.bibEntries) {
        if (seenKeys.has(bib.key)) {
          continue;
        }
        seenKeys.add(bib.key);
        const detail = [bib.author, bib.year].filter(Boolean).join(" · ") || bib.entryType;
        const info = bib.title
          ? `${bib.title} (${bib.sourceFile})`
          : bib.sourceFile;
        options.push({
          label: bib.key,
          type: "constant",
          detail,
          info,
          boost: 10,
        });
      }

      for (const item of docCtx.bibitems) {
        if (!seenKeys.has(item.key)) {
          seenKeys.add(item.key);
          options.push({
            label: item.key,
            type: "constant",
            detail: `bibitem L${item.line}`,
          });
        }
      }

      return {
        from: trigger.from,
        options,
        validFor: VALID_PATH_KEY_RE,
      };
    }

    if (trigger.kind === "includegraphics") {
      const options: Completion[] = data.projectImages.map((imgPath) => ({
        label: imgPath,
        type: "file",
        detail: "image",
      }));
      return {
        from: trigger.from,
        options,
        validFor: VALID_PATH_KEY_RE,
      };
    }

    if (trigger.kind === "input") {
      const options: Completion[] = data.projectTexFiles.map((texPath) => ({
        label: texPath,
        type: "file",
        detail: ".tex",
      }));
      return {
        from: trigger.from,
        options,
        validFor: VALID_PATH_KEY_RE,
      };
    }

    // trigger.kind === "command" (`\...`)
    const options: Completion[] = [];
    const seenCmds = new Set<string>();

    for (const cc of docCtx.customCommands) {
      if (seenCmds.has(cc.name)) {
        continue;
      }
      seenCmds.add(cc.name);
      const argsTpl = Array.from(
        { length: cc.arity },
        (_, idx) => `{\${${idx + 1}:arg${idx + 1}}}`,
      ).join("");
      options.push(
        snippetCompletion(`\\${cc.name}${argsTpl}`, {
          label: `\\${cc.name}`,
          type: "function",
          detail: `L${cc.line}`,
          info:
            data.uiLang === "ar"
              ? "أمر مخصّص في هذا المستند"
              : data.uiLang === "en"
                ? "Custom document command"
                : "Macro définie dans ce document",
          boost: 25,
        }),
      );
    }

    for (const entry of LATEX_COMMANDS) {
      if (seenCmds.has(entry.name)) {
        continue;
      }
      seenCmds.add(entry.name);
      const pkgLoaded = entry.pkg ? docCtx.loadedPackages.has(entry.pkg) : false;
      const detail = entry.pkg
        ? pkgLoaded
          ? `✓ ${entry.pkg}`
          : entry.pkg
        : undefined;

      options.push(
        snippetCompletion(entry.snippet, {
          label: `\\${entry.name}`,
          type:
            entry.category === "math" || entry.category === "symbol"
              ? "constant"
              : "keyword",
          ...(detail ? { detail } : {}),
          info: getLocalizedDesc(entry, data.uiLang),
          boost: pkgLoaded ? 15 : 0,
        }),
      );
    }

    return {
      from: trigger.from,
      options,
      validFor: /^\\[A-Za-z@*]*$/,
    };
  };
}

function hasUnmatchedBeginAfter(
  textAfterCursor: string,
  envName: string,
): boolean {
  let depth = 0;
  const escaped = envName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tokenRe = new RegExp(`\\\\(begin|end)\\s*\\{\\s*${escaped}\\s*\\}`, "g");

  for (const rawLine of textAfterCursor.split(/\r?\n/)) {
    const code = stripUnescapedComment(rawLine);
    if (!code) {
      continue;
    }
    tokenRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(code)) !== null) {
      if (m[1] === "begin") {
        depth++;
      } else {
        depth--;
        if (depth < 0) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Raccourci `Entrée` intelligent : si le curseur vient de taper `\begin{env}`
 * en fin de ligne sans `\end{env}` correspondant ensuite, insère automatiquement
 * le corps indenté et `\end{env}`.
 */
export const smartEnterCloseBeginEnv: KeyBinding = {
  key: "Enter",
  run(view: EditorView): boolean {
    if (completionStatus(view.state) === "active") {
      return false;
    }
    const sel = view.state.selection.main;
    if (!sel.empty) {
      return false;
    }

    const line = view.state.doc.lineAt(sel.head);
    const before = line.text.slice(0, sel.head - line.from);
    const after = line.text.slice(sel.head - line.from);
    if (!/^\s*$/.test(after)) {
      return false;
    }

    const m = /^(\s*)\\begin\{([A-Za-z0-9*_-]+)\}(?:\[[^\]]*\])?\s*$/.exec(
      before,
    );
    if (!m) {
      return false;
    }

    const indent = m[1] ?? "";
    const envName = m[2]!;
    const docAfter = view.state.doc.sliceString(sel.head);
    if (!hasUnmatchedBeginAfter(docAfter, envName)) {
      return false;
    }

    const innerPrefix =
      envName === "itemize" || envName === "enumerate" || envName === "description"
        ? "\\item "
        : "";
    const firstInnerLine = `\n${indent}  ${innerPrefix}`;
    const closingLine = `\n${indent}\\end{${envName}}`;
    const insert = `${firstInnerLine}${closingLine}`;
    const newCursor = sel.head + firstInnerLine.length;

    view.dispatch({
      changes: { from: sel.head, to: sel.head, insert },
      selection: { anchor: newCursor },
      scrollIntoView: true,
    });
    return true;
  },
};

export function wathiqaLatexAutocompleteExtensions(
  getData: () => LatexCompletionProviderData,
): Extension[] {
  return [
    closeBrackets(),
    autocompletion({
      override: [createLatexCompletionSource(getData)],
      activateOnTyping: true,
      maxRenderedOptions: 60,
      icons: false,
    }),
    Prec.high(
      keymap.of([
        {
          key: "Tab",
          run: (view) =>
            completionStatus(view.state) === "active"
              ? acceptCompletion(view)
              : false,
        },
        ...completionKeymap,
        smartEnterCloseBeginEnv,
        ...closeBracketsKeymap,
      ]),
    ),
  ];
}
