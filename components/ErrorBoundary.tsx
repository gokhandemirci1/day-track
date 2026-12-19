"use client";
import { Component, type ReactNode } from "react";
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="card m-4 sm:m-6">
        <h2 className="h2">Bir şeyler ters gitti</h2>
        <p className="mb-3 text-sm text-mute">{this.state.error.message}</p>
        <p className="mb-3 text-sm">Verilerin tarayıcıda duruyor. Sayfayı yenile; sorun sürerse Ayarlar bölümünden yedek al.</p>
        <button className="btn-p" onClick={() => this.setState({ error: null })}>Tekrar dene</button>
      </div>
    );
  }
}
