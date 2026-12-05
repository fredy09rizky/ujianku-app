import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Last-resort guard: a render crash must never leave a blank white page.
 * Shows an Indonesian explanation plus a reload action.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Never log session tokens or user data here; only the technical cause.
    console.error("AdminUjian render error", error.message, info.componentStack);
  }

  private reload = (): void => {
    window.location.reload();
  };

  private backToDashboard = (): void => {
    window.history.pushState(null, "", "/");
    window.location.reload();
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface p-6">
        <div className="w-full max-w-md rounded-[12px] border border-border bg-bg p-6">
          <h1 className="text-[15px] font-semibold text-text">Terjadi kesalahan pada halaman</h1>
          <p className="mt-2 text-[15px] text-text-2">
            Halaman ini gagal ditampilkan. Akun dan data di server tidak terpengaruh.
            Muat ulang halaman, atau kembali ke dashboard untuk melanjutkan.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={this.reload}
              className="inline-flex h-11 items-center justify-center rounded-[8px] bg-primary px-4 text-[15px] font-medium text-white hover:bg-primary-hover"
            >
              Muat ulang halaman
            </button>
            <button
              type="button"
              onClick={this.backToDashboard}
              className="inline-flex h-11 items-center justify-center rounded-[8px] border border-border bg-bg px-4 text-[15px] font-medium text-text hover:bg-surface"
            >
              Kembali ke dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }
}
