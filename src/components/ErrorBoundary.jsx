import { Component } from "react";

import Icon from "./Icon";
// Catches render/runtime errors anywhere below it so a bug (or a mid-session
// service-worker update swapping out stale chunks) shows a recoverable screen
// instead of a silent blank/white page.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("App crashed:", error, info?.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ minHeight: "var(--page-h)", boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, background: "var(--bg)", color: "var(--text)", textAlign: "center" }}>
          <div style={{ marginBottom: 12, color: "var(--accent)" }}><Icon name="course" size={32} /></div>
          <div style={{ fontSize: 16, fontWeight:700, marginBottom: 8 }}>Something went wrong</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 20, maxWidth: 320 }}>
            The app hit an error and couldn't continue. This usually clears up with a reload.
          </div>
          <button
            onClick={() => { this.setState({ error: null }); window.location.reload(); }}
            style={{ padding: "12px 24px", background: "var(--primary)", border: "none", borderRadius:2, color:"var(--on-primary)", fontWeight:700, fontSize: 14, cursor: "pointer" }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
