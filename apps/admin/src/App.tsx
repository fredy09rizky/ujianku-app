import { useEffect } from "react";
import { AuthProvider, useAuth } from "./lib/auth";
import { RouterProvider, matchPath, useRouter } from "./lib/router";
import { ToastProvider } from "./components/ui";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/Login";
import { DashboardPage } from "./pages/Dashboard";
import { UjianPage } from "./pages/Ujian";
import { TokenCardsPage } from "./pages/TokenCards";
import { SiswaPage } from "./pages/Siswa";
import { KelasPage } from "./pages/Kelas";
import { MonitorPage } from "./pages/Monitor";
import { AktivitasPage } from "./pages/Aktivitas";
import { BeritaAcaraPage } from "./pages/BeritaAcara";
import { PengaturanPage } from "./pages/Pengaturan";
import { Card, Button, EmptyState } from "./components/ui";
import { Logo } from "./components/Logo";

function titleFor(path: string): string {
  if (path === "/login") {
    return "Masuk · AdminUjian";
  }
  if (path === "/") {
    return "Dashboard · AdminUjian";
  }
  if (path.startsWith("/ujian/") && path.endsWith("/tokens")) {
    return "Kartu Token · AdminUjian";
  }
  if (path.startsWith("/ujian")) {
    return "Kelola Ujian · AdminUjian";
  }
  if (path.startsWith("/monitor")) {
    return "Monitor · AdminUjian";
  }
  if (path.startsWith("/siswa")) {
    return "Kelola Siswa · AdminUjian";
  }
  if (path.startsWith("/kelas")) {
    return "Kelas & Jurusan · AdminUjian";
  }
  if (path.startsWith("/aktivitas")) {
    return "Aktivitas · AdminUjian";
  }
  if (path.startsWith("/berita-acara")) {
    return "Berita Acara · AdminUjian";
  }
  if (path.startsWith("/pengaturan")) {
    return "Pengaturan · AdminUjian";
  }
  return "AdminUjian";
}

function NotFound() {
  const { navigate } = useRouter();
  return (
    <div>
      <h1 className="mb-4 text-[24px] font-semibold tracking-[-0.02em]">
        Halaman tidak ditemukan
      </h1>
      <Card>
        <EmptyState
          title="Tautan tidak tersedia"
          description="Tautan yang kamu buka tidak tersedia. Kembali ke dashboard untuk melanjutkan."
          action={<Button onClick={() => navigate("/")}>Kembali ke dashboard</Button>}
        />
      </Card>
    </div>
  );
}

function PageForPath({ path }: { path: string }) {
  if (path === "/") {
    return <DashboardPage />;
  }
  if (path === "/ujian") {
    return <UjianPage />;
  }
  const tokenMatch = matchPath("/ujian/:id/tokens", path);
  if (tokenMatch) {
    const examId = Number(tokenMatch.id);
    if (Number.isInteger(examId) && examId > 0) {
      return <TokenCardsPage examId={examId} />;
    }
    return <NotFound />;
  }
  if (path === "/monitor") {
    return <MonitorPage />;
  }
  if (path === "/siswa") {
    return <SiswaPage />;
  }
  if (path === "/kelas") {
    return <KelasPage />;
  }
  if (path === "/aktivitas") {
    return <AktivitasPage />;
  }
  if (path === "/berita-acara") {
    return <BeritaAcaraPage />;
  }
  if (path === "/pengaturan") {
    return <PengaturanPage />;
  }
  return <NotFound />;
}

function Shell() {
  const { admin, loading } = useAuth();
  const { path, navigate } = useRouter();

  useEffect(() => {
    document.title = titleFor(path);
  }, [path]);

  useEffect(() => {
    if (admin && path === "/login") {
      navigate("/", { replace: true });
    }
  }, [admin, path, navigate]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface">
        <Logo size={48} withWordmark={false} />
        <p className="text-[15px] text-text-2">Memeriksa sesi...</p>
      </div>
    );
  }

  if (!admin || path === "/login") {
    return <LoginPage />;
  }

  return (
    <Layout>
      <PageForPath path={path} />
    </Layout>
  );
}

export function App() {
  return (
    <RouterProvider>
      <ToastProvider>
        <AuthProvider>
          <Shell />
        </AuthProvider>
      </ToastProvider>
    </RouterProvider>
  );
}
