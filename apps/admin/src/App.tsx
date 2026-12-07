import { useEffect } from "react";
import { AuthProvider, useAuth } from "./lib/auth";
import { RouterProvider, matchPath, useRouter } from "./lib/router";
import { ToastProvider, Button, Card, EmptyState, PageHeader } from "./components/ui";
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
import { AkunPage } from "./pages/Akun";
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
  if (path.startsWith("/akun")) {
    return "Akun · AdminUjian";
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
      <PageHeader title="Halaman tidak ditemukan" />
      <Card>
        <EmptyState
          title="Tautan tidak tersedia"
          description="Periksa kembali alamatnya, atau kembali ke dashboard untuk melanjutkan."
          action={<Button onClick={() => navigate("/")}>Ke dashboard</Button>}
        />
      </Card>
    </div>
  );
}

/** Guru accounts may reach owner-only routes only by typing the URL directly. */
function OwnerOnly() {
  const { navigate } = useRouter();
  return (
    <div>
      <PageHeader title="Hanya pemilik" />
      <Card>
        <EmptyState
          icon="lock"
          title="Halaman khusus pemilik"
          description="Akun guru tidak dapat membuka halaman ini."
          action={<Button onClick={() => navigate("/")}>Ke dashboard</Button>}
        />
      </Card>
    </div>
  );
}

function PageForPath({ path, isOwner }: { path: string; isOwner: boolean }) {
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
  if (path === "/akun") {
    return isOwner ? <AkunPage /> : <OwnerOnly />;
  }
  if (path === "/pengaturan") {
    return isOwner ? <PengaturanPage /> : <OwnerOnly />;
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
    // Normalize a trailing slash (e.g. "/login/") so every route matches the
    // same path the SPA knows how to render.
    if (path.length > 1 && path.endsWith("/")) {
      navigate(path.replace(/\/+$/, ""), { replace: true });
    }
  }, [path, navigate]);

  useEffect(() => {
    if (admin && path === "/login") {
      navigate("/", { replace: true });
    }
  }, [admin, path, navigate]);

  // A logged-out visitor deep-linking into the SPA belongs on /login, not on a
  // dashboard URL that silently renders the login form.
  useEffect(() => {
    if (!loading && !admin && path !== "/login") {
      navigate("/login", { replace: true });
    }
  }, [admin, loading, path, navigate]);

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-surface">
        <Logo size={40} withWordmark={false} />
        <p className="text-[13px] text-text-2">Memeriksa sesi...</p>
      </div>
    );
  }

  if (!admin || path === "/login") {
    return <LoginPage />;
  }

  return (
    <Layout>
      <PageForPath path={path} isOwner={admin.role === "OWNER"} />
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
