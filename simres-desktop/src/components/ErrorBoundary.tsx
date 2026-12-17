import { Component, type ErrorInfo, type ReactNode } from "react";

/** Menangkap error render supaya jendela tidak putih kosong: tampilkan pesannya dan tombol muat ulang. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Render gagal:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div role="alert" style={{ padding: "48px 40px", maxWidth: 760, margin: "0 auto", font: "14px/1.6 system-ui, sans-serif", color: "#111" }}>
        <h2 style={{ margin: "0 0 8px", fontSize: 20 }}>Tampilan gagal dimuat</h2>
        <p style={{ margin: "0 0 14px", color: "#5b6371" }}>Terjadi error saat menggambar halaman. Muat ulang untuk mencoba lagi.</p>
        <pre style={{ margin: "0 0 18px", padding: 14, borderRadius: 10, background: "#f4f5f8", whiteSpace: "pre-wrap", fontSize: 12 }}>{String(error.stack ?? error.message)}</pre>
        <button type="button" onClick={() => window.location.reload()} style={{ padding: "8px 16px", border: 0, borderRadius: 8, background: "#111", color: "#fff", cursor: "pointer", font: "inherit" }}>
          Muat ulang
        </button>
      </div>
    );
  }
}
