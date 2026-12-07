import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./ui";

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
        <div className="card w-full max-w-md bg-bg p-6">
          <h1 className="text-[15px] font-semibold text-text">Terjadi kesalahan pada halaman</h1>
          <p className="mt-2 text-[15px] leading-6 text-text-2">
            Halaman ini gagal ditampilkan. Akun dan data di server tidak terpengaruh. Muat ulang
            halaman, atau kembali ke dashboard untuk melanjutkan.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button onClick={this.reload}>Muat ulang halaman</Button>
            <Button variant="secondary" onClick={this.backToDashboard}>
              Kembali ke dashboard
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
