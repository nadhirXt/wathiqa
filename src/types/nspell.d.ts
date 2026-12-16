declare module "nspell" {
  interface NSpellInstance {
    correct(word: string): boolean;
    suggest(word: string): string[];
    add(word: string): NSpellInstance;
    remove(word: string): NSpellInstance;
    personal(dic: string): NSpellInstance;
  }

  function nspell(aff: string | Uint8Array, dic?: string | Uint8Array): NSpellInstance;
  export default nspell;
}

declare module "@dict-fr/index.aff?raw" {
  const content: string;
  export default content;
}
declare module "@dict-fr/index.dic?raw" {
  const content: string;
  export default content;
}
declare module "@dict-en/index.aff?raw" {
  const content: string;
  export default content;
}
declare module "@dict-en/index.dic?raw" {
  const content: string;
  export default content;
}
