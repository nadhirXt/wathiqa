import React from "react";

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("Wathiqa Studio runtime error:", error, info);
  }

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          background: "var(--bg-app, #111215)",
          color: "var(--text-light, #f3f4f6)",
          fontFamily: "var(--font-ui, system-ui, sans-serif)",
        }}
      >
        <div
          style={{
            width: "min(640px, 100%)",
            background: "var(--bg-panel, #16181d)",
            border: "1px solid var(--border-strong, rgba(255, 255, 255, 0.14))",
            borderRadius: "var(--radius-lg, 12px)",
            padding: "24px",
            boxShadow: "var(--shadow-md, 0 12px 32px rgba(0, 0, 0, 0.42))",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <h1 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>
            Une erreur d&apos;affichage est survenue dans Wathiqa Studio
          </h1>
          <pre
            dir="ltr"
            style={{
              margin: 0,
              padding: "12px",
              overflowX: "auto",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              borderRadius: "var(--radius-sm, 6px)",
              background: "var(--bg-inset, #0d0e11)",
              border: "1px solid var(--danger-border, rgba(242, 169, 169, 0.32))",
              color: "var(--danger-text, #fecaca)",
              fontFamily: "var(--font-mono, monospace)",
              fontSize: "12.5px",
            }}
          >
            {error.message || String(error)}
          </pre>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              style={{
                padding: "8px 14px",
                borderRadius: "var(--radius-sm, 6px)",
                border: "1px solid var(--accent-primary, #3b6fd9)",
                background: "var(--accent-primary, #3b6fd9)",
                color: "#ffffff",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Réessayer
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: "8px 14px",
                borderRadius: "var(--radius-sm, 6px)",
                border: "1px solid var(--border-strong, rgba(255, 255, 255, 0.14))",
                background: "var(--bg-surface, #1d2027)",
                color: "var(--text-light, #f3f4f6)",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Recharger
            </button>
          </div>
        </div>
      </div>
    );
  }
}
