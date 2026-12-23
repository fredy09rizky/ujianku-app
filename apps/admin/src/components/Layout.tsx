import { useState, type ReactNode } from "react";
import { ADMIN_NAME, ADMIN_TAGLINE } from "@ujianku/shared";
import { useAuth } from "../lib/auth";
import { adminRoleLabel, cn } from "../lib/format";
import { useRouter } from "../lib/router";
import { Modal } from "./ui";
import { Icon, type IconName } from "./icons";
import { Logo } from "./Logo";
import { ChangePasswordModal } from "./ChangePasswordModal";

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

const MAIN_NAV: NavItem[] = [
  { to: "/", label: "Beranda", icon: "dashboard" },
  { to: "/ujian", label: "Kelola Ujian", icon: "exam" },
  { to: "/monitor", label: "Pemantauan", icon: "monitor" },
  { to: "/siswa", label: "Kelola Siswa", icon: "students" },
  { to: "/kelas", label: "Kelas & Jurusan", icon: "classes" },
  { to: "/aktivitas", label: "Aktivitas", icon: "activity" },
  { to: "/berita-acara", label: "Berita Acara", icon: "document" },
];

const OWNER_NAV: NavItem[] = [
  { to: "/akun", label: "Akun", icon: "user" },
  { to: "/pengaturan", label: "Pengaturan", icon: "settings" },
];

interface NavGroup {
  title: string;
  items: NavItem[];
}

/** Desktop sidebar grouping; the mobile bottom nav keeps the flat order. */
const MAIN_GROUPS: NavGroup[] = [
  { title: "Utama", items: MAIN_NAV.slice(0, 3) },
  { title: "Operasional", items: MAIN_NAV.slice(3) },
];
const OWNER_GROUP: NavGroup = { title: "Sistem", items: OWNER_NAV };

function isActive(path: string, to: string): boolean {
  if (to === "/") {
    return path === "/";
  }
  return path === to || path.startsWith(`${to}/`);
}

export function Layout({ children }: { children: ReactNode }) {
  const { admin, logout } = useAuth();
  const { path, navigate } = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const isOwner = admin?.role === "OWNER";
  const nav: NavItem[] = isOwner ? [...MAIN_NAV, ...OWNER_NAV] : MAIN_NAV;
  const groups: NavGroup[] = isOwner ? [...MAIN_GROUPS, OWNER_GROUP] : MAIN_GROUPS;

  const handleLogout = async (): Promise<void> => {
    setMoreOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  const openPassword = (): void => {
    setMoreOpen(false);
    setPasswordOpen(true);
  };

  const navLink = (item: NavItem): ReactNode => {
    const active = isActive(path, item.to);
    return (
      <button
        key={item.to}
        type="button"
        onClick={() => {
          setMoreOpen(false);
          navigate(item.to);
        }}
        className={cn(
          "flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium transition-colors",
          active
            ? "bg-primary-subtle text-primary"
            : "text-text-2 hover:bg-surface-2 hover:text-text",
        )}
        aria-current={active ? "page" : undefined}
      >
        <Icon name={item.icon} size={16} />
        <span className="truncate">{item.label}</span>
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-surface">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-[8px] focus:bg-bg focus:px-4 focus:py-2 focus:text-[13px] focus:font-medium focus:text-primary focus:shadow-overlay"
      >
        Lewati ke konten
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[220px] flex-col border-r border-border bg-bg lg:flex">
        <div className="flex h-14 items-center border-b border-border px-4">
          <Logo size={28} />
        </div>
        <nav
          className="scroll-thin flex-1 overflow-y-auto px-2 py-3"
          aria-label="Navigasi utama"
        >
          {groups.map((group) => (
            <div key={group.title} className="mb-1">
              <p className="px-3 pb-1 pt-2 text-[12px] font-medium text-text-2">{group.title}</p>
              <div className="space-y-1">{group.items.map((item) => navLink(item))}</div>
            </div>
          ))}
        </nav>
        <div className="border-t border-border p-2">
          <div className="mb-2 rounded-[8px] bg-surface px-3 py-2">
            <p className="truncate text-[13px] font-medium">{admin?.nama_display}</p>
            <p className="truncate text-[12px] text-text-2">
              {admin ? adminRoleLabel(admin.role) : ""} &middot; @{admin?.username}
            </p>
          </div>
          <button
            type="button"
            onClick={openPassword}
            className="flex min-h-[44px] w-full items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] font-medium text-text-2 hover:bg-surface-2 hover:text-text"
          >
            <Icon name="key" size={16} />
            Ubah password
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex min-h-[44px] w-full items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] font-medium text-text-2 hover:bg-danger-bg hover:text-danger-text"
          >
            <Icon name="logout" size={16} />
            Keluar
          </button>
          <p className="mt-2 hidden px-1 text-[12px] leading-4 text-text-2 xl:block">
            {ADMIN_TAGLINE}
          </p>
        </div>
      </aside>

      <div className="admin-main lg:pl-[220px]">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-bg px-3 lg:hidden">
          <button
            type="button"
            onClick={() => navigate("/")}
            aria-label="Beranda AdminUjian"
            className="-ml-1 flex h-11 w-11 items-center justify-center rounded-[8px]"
          >
            <Logo size={26} />
          </button>
          <div className="flex items-center gap-1">
            <span className="max-w-[140px] truncate text-[12px] text-text-2">
              {admin?.nama_display}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex h-11 w-11 items-center justify-center rounded-[8px] text-text-2 hover:bg-surface-2"
              aria-label="Keluar"
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1280px] px-4 py-5 pb-24 outline-none sm:px-6 sm:py-6 lg:pb-10"
        >
          {children}
          <footer className="mt-10 hidden text-[12px] text-text-2 lg:block">
            {ADMIN_NAME} &middot; {ADMIN_TAGLINE}
          </footer>
        </main>
      </div>

      <nav
        className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Navigasi bawah"
      >
        {MAIN_NAV.slice(0, 4).map((item) => {
          const active = isActive(path, item.to);
          return (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className={cn(
                "flex min-h-[54px] flex-col items-center justify-center gap-1 text-[12px] font-medium",
                active ? "text-primary" : "text-text-2",
              )}
              aria-current={active ? "page" : undefined}
            >
              <Icon name={item.icon} size={20} />
              {item.label.replace("Kelola ", "")}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn(
            "flex min-h-[54px] flex-col items-center justify-center gap-1 text-[12px] font-medium",
            nav.slice(4).some((item) => isActive(path, item.to)) ? "text-primary" : "text-text-2",
          )}
        >
          <Icon name="more" size={20} />
          Lainnya
        </button>
      </nav>

      <Modal
        open={moreOpen}
        title="Menu lainnya"
        onClose={() => setMoreOpen(false)}
        size="sm"
      >
        <div className="space-y-0.5">{nav.slice(4).map((item) => navLink(item))}</div>
        <div className="mt-3 space-y-0.5 border-t border-border pt-3">
          <button
            type="button"
            onClick={openPassword}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-text-2 hover:bg-surface-2 hover:text-text"
          >
            <Icon name="key" size={16} />
            Ubah password
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-text-2 hover:bg-danger-bg hover:text-danger-text"
          >
            <Icon name="logout" size={20} />
            Keluar
          </button>
        </div>
        <div className="mt-3 flex items-center justify-between rounded-[8px] bg-surface px-3 py-2 text-[12px] text-text-2">
          <span>
            Masuk sebagai <strong className="font-medium text-text">{admin?.nama_display}</strong>
          </span>
          <span>{admin ? adminRoleLabel(admin.role) : ""}</span>
        </div>
      </Modal>

      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}
