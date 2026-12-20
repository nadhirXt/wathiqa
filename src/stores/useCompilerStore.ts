import { create } from "zustand";
import type { CompileResult, EngineChoice } from "../compilerClient.ts";
import type { PackageInstallFeedback } from "../panels/TexEnvPanel.tsx";
import {
  loadCustomTexBinDir,
  loadProjectShellEscape,
  type LocalPackageIndex,
  type TexEnvironmentInfo,
} from "../texEnvClient.ts";

export interface CompilerStoreState {
  engineChoice: EngineChoice;
  livePreviewEnabled: boolean;
  isCompiling: boolean;
  lastCompile: CompileResult | null;
  pdfBytes: Uint8Array | null;
  diagnostics: CompileResult["diagnostics"];
  synctexPath: string | null;
  lastCompiledMasterPath: string | null;
  customTexBinDir: string;
  texEnvInfo: TexEnvironmentInfo | null;
  localPackageIndex: LocalPackageIndex | null;
  allowShellEscape: boolean;
  installingPackage: string | null;
  installFeedback: PackageInstallFeedback | null;

  setEngineChoice: (engine: EngineChoice) => void;
  setLivePreviewEnabled: (enabled: boolean) => void;
  setIsCompiling: (compiling: boolean) => void;
  setLastCompile: (res: CompileResult | null) => void;
  setPdfBytes: (bytes: Uint8Array | null) => void;
  setLastCompiledMasterPath: (path: string | null) => void;
  setCustomTexBinDir: (dir: string) => void;
  setTexEnvInfo: (info: TexEnvironmentInfo | null) => void;
  setLocalPackageIndex: (index: LocalPackageIndex | null) => void;
  setAllowShellEscape: (enabled: boolean) => void;
  setInstallingPackage: (pkg: string | null) => void;
  setInstallFeedback: (feedback: PackageInstallFeedback | null) => void;
}

export const useCompilerStore = create<CompilerStoreState>((set) => ({
  engineChoice: "auto",
  livePreviewEnabled: true,
  isCompiling: false,
  lastCompile: null,
  pdfBytes: null,
  diagnostics: [],
  synctexPath: null,
  lastCompiledMasterPath: null,
  customTexBinDir: loadCustomTexBinDir(),
  texEnvInfo: null,
  localPackageIndex: null,
  allowShellEscape: loadProjectShellEscape(null),
  installingPackage: null,
  installFeedback: null,

  setEngineChoice: (engineChoice) => set({ engineChoice }),
  setLivePreviewEnabled: (livePreviewEnabled) => set({ livePreviewEnabled }),
  setIsCompiling: (isCompiling) => set({ isCompiling }),
  setLastCompile: (lastCompile) =>
    set({
      lastCompile,
      diagnostics: lastCompile?.diagnostics ?? [],
      synctexPath: lastCompile?.synctexPath ?? null,
    }),
  setPdfBytes: (pdfBytes) => set({ pdfBytes }),
  setLastCompiledMasterPath: (lastCompiledMasterPath) =>
    set({ lastCompiledMasterPath }),
  setCustomTexBinDir: (customTexBinDir) => set({ customTexBinDir }),
  setTexEnvInfo: (texEnvInfo) => set({ texEnvInfo }),
  setLocalPackageIndex: (localPackageIndex) => set({ localPackageIndex }),
  setAllowShellEscape: (allowShellEscape) => set({ allowShellEscape }),
  setInstallingPackage: (installingPackage) => set({ installingPackage }),
  setInstallFeedback: (installFeedback) => set({ installFeedback }),
}));
