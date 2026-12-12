/**
 * Registre léger de la cible mathématique active (input InlineMathView ou
 * textarea MathBlockView) afin que la fenêtre Symboles Mathématiques puisse
 * insérer un symbole directement à la position du curseur sans voler le focus.
 */
export interface ActiveMathInputHandle {
  insertLatex: (latex: string, cursorOffset?: number) => void;
}

let activeMathInput: ActiveMathInputHandle | null = null;
let pendingInlineAutoEdit: {
  rawLatex: string;
  cursorOffset: number;
  expiresAt: number;
} | null = null;

export function registerActiveMathInput(handle: ActiveMathInputHandle): void {
  activeMathInput = handle;
}

export function unregisterActiveMathInput(handle: ActiveMathInputHandle): void {
  if (activeMathInput === handle) {
    activeMathInput = null;
  }
}

export function insertIntoActiveMathInput(
  latex: string,
  cursorOffset?: number,
): boolean {
  if (!activeMathInput) {
    return false;
  }
  activeMathInput.insertLatex(latex, cursorOffset);
  return true;
}

/**
 * Planifie l'ouverture immédiate en édition d'un nœud InlineMath nouvellement créé
 * (ex. insertion de `\frac{}{}` dans du texte normal) avec placement du curseur
 * dans le premier emplacement `{}` sans polluer le schéma TipTap ni `origFingerprint`.
 */
export function setPendingInlineMathAutoEdit(
  rawLatex: string,
  cursorOffset: number,
): void {
  pendingInlineAutoEdit = {
    rawLatex,
    cursorOffset,
    expiresAt: Date.now() + 1500,
  };
}

export function consumePendingInlineMathAutoEdit(
  rawLatex: string,
): number | null {
  if (!pendingInlineAutoEdit) {
    return null;
  }
  if (Date.now() > pendingInlineAutoEdit.expiresAt) {
    pendingInlineAutoEdit = null;
    return null;
  }
  if (pendingInlineAutoEdit.rawLatex === rawLatex) {
    const offset = pendingInlineAutoEdit.cursorOffset;
    pendingInlineAutoEdit = null;
    return offset;
  }
  return null;
}