import { Component } from "react";

/* React 19 unmounts the entire tree on an uncaught render error, which
 * produces the "blank black screen" symptom. This boundary catches any
 * render/lifecycle error and shows a readable report with recovery options
 * instead of leaving an empty page. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[ErrorBoundary]", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;

    const err = this.state.error;
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : "";

    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0b0f17",
          color: "#e2e8f0",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          padding: 24,
        }}
      >
        <div
          style={{
            maxWidth: 720,
            width: "100%",
            background: "#111827",
            border: "1px solid rgba(248,113,113,.4)",
            borderRadius: 12,
            padding: 24,
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: 18, color: "#f87171" }}>
            ⚠ Something broke in the UI
          </h1>
          <p style={{ margin: "0 0 16px", fontSize: 13, lineHeight: 1.5 }}>
            The app hit an unexpected error (shown below). You can retry or
            reload — your keys and settings are saved to this browser and will
            come back.
          </p>
          <pre
            style={{
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontSize: 12,
              lineHeight: 1.5,
              background: "#0b0f17",
              border: "1px solid #1e293b",
              borderRadius: 8,
              padding: 12,
              maxHeight: 300,
              overflow: "auto",
              margin: "0 0 16px",
            }}
          >
            {message}
            {stack ? `\n\n${stack}` : ""}
          </pre>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => this.setState({ error: null })}
              style={{
                background: "#f87171",
                color: "#0b0f17",
                border: "none",
                borderRadius: 8,
                padding: "8px 16px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{
                background: "transparent",
                color: "#e2e8f0",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: "8px 16px",
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}