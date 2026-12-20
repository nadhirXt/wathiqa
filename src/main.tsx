import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { AppErrorBoundary } from "./components/AppErrorBoundary.tsx";
import "katex/dist/katex.min.css";
import "./styles/tokens.css";
import "./styles/layout.css";
import "./styles/editor-code.css";
import "./styles/editor.css";
import "./styles/ribbon.css";
import "./styles/modals.css";
import "./styles/theme-studio.css";
import "./styles/tikz.css";
import "./styles/editorial.css";
import "./styles/ux-simple.css";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Élément #root introuvable dans index.html");
}

createRoot(rootEl).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
