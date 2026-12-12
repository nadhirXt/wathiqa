export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords: readonly string[];
  run: () => void;
}

export function filterPaletteCommands(
  commands: readonly PaletteCommand[],
  rawQuery: string,
): PaletteCommand[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return [...commands];
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  return commands.filter((cmd) => {
    const haystack = [cmd.label, cmd.category, cmd.shortcut ?? "", ...cmd.keywords]
      .join(" ")
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}
