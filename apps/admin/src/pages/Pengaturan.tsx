import { useCallback, useEffect, useState } from "react";
import type {
  AdminAccountRow,
  AdminRole,
  AppSettings,
  SettingsData,
} from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { MONITOR_POLL_SEC } from "@ujianku/shared";
import { formatDate, adminRoleLabel } from "../lib/format";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";

interface SettingsForm {
  heartbeat_sec: string;
  offline_tolerance_sec: string;
  grace_submit_sec: string;
  max_exit_forced: string;
  min_battery_to_start: string;
  max_backup_token_per_sesi: string;
  strict_ca_block: boolean;
  strict_root_block: boolean;
}

function toForm(settings: AppSettings): SettingsForm {
  return {
    heartbeat_sec: String(settings.heartbeat_sec),
    offline_tolerance_sec: String(settings.offline_tolerance_sec),
    grace_submit_sec: String(settings.grace_submit_sec),
    max_exit_forced: String(settings.max_exit_forced),
    min_battery_to_start: String(settings.min_battery_to_start),
    max_backup_token_per_sesi: String(settings.max_backup_token_per_sesi),
    strict_ca_block: settings.strict_ca_block,
    strict_root_block: settings.strict_root_block,
  };
}

function numberInRange(value: string, min: number, max: number): number | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}

function AdminForm({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: AdminAccountRow | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [username, setUsername] = useState("");
  const [nama, setNama] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AdminRole>("ADMIN");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setUsername(target?.username ?? "");
      setNama(target?.nama_display ?? "");
      setPassword("");
      setRole(target?.role ?? "ADMIN");
      setError(null);
    }
  }, [open, target]);

  const submit = async (): Promise<void> => {
    if (!target && (username.trim().length < 3 || password.length < 6 || !nama.trim())) {
      setError("Username minimal 3 karakter, password minimal 6 karakter, dan nama wajib diisi.");
      return;
    }
    if (target && password && password.length < 6) {
      setError("Password baru minimal 6 karakter.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (target) {
        const body: Record<string, unknown> = {
          nama_display: nama.trim(),
          role,
        };
        if (password) {
          body.password = password;
        }
        await api<AdminAccountRow>(`/admin/admins/${target.id}`, { method: "PATCH", body });
        onSaved("Akun guru diperbarui.");
      } else {
        await api<AdminAccountRow>("/admin/admins", {
          method: "POST",
          body: {
            username: username.trim(),
            password,
            nama_display: nama.trim(),
            role,
          },
        });
        onSaved("Akun guru ditambahkan.");
      }
      onClose();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={target ? "Ubah akun guru" : "Tambah akun guru"}
      description="Hanya pemilik yang dapat mengelola akun guru. Satu akun hanya aktif di satu perangkat."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="admin-form" loading={saving}>
            Simpan
          </Button>
        </>
      }
    >
      <form
        id="admin-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Field label="Username" htmlFor="admin-username">
          <Input
            id="admin-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            disabled={Boolean(target) || saving}
            autoCapitalize="none"
            autoCorrect="off"
            maxLength={32}
          />
        </Field>
        <Field label="Nama tampilan" htmlFor="admin-nama">
          <Input
            id="admin-nama"
            value={nama}
            onChange={(event) => setNama(event.target.value)}
            disabled={saving}
            maxLength={80}
          />
        </Field>
        <Field
          label={target ? "Password baru (opsional)" : "Password"}
          hint={target ? "Kosongkan jika tidak ingin mengganti password." : "Minimal 6 karakter."}
          htmlFor="admin-password"
        >
          <Input
            id="admin-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={saving}
            autoComplete="new-password"
          />
        </Field>
        <Field label="Peran" htmlFor="admin-role">
          <Select
            id="admin-role"
            value={role}
            onChange={(event) => setRole(event.target.value as AdminRole)}
            disabled={saving}
          >
            <option value="ADMIN">Admin</option>
            <option value="OWNER">Pemilik</option>
          </Select>
        </Field>
      </form>
    </Modal>
  );
}

export function PengaturanPage() {
  const { admin } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [admins, setAdmins] = useState<AdminAccountRow[]>([]);
  const [adminsError, setAdminsError] = useState<string | null>(null);
  const [adminsLoading, setAdminsLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<AdminAccountRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminAccountRow | null>(null);
  const [working, setWorking] = useState(false);

  const isOwner = admin?.role === "OWNER";

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setSettingsError(null);
    try {
      const data = await api<SettingsData>("/admin/settings");
      setForm(toForm(data.settings));
    } catch (caught) {
      // A failed first load used to leave an almost blank page.
      setSettingsError(describeError(caught));
      toast.push(describeError(caught), "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadAdmins = useCallback(async () => {
    if (!isOwner) {
      return;
    }
    setAdminsLoading(true);
    setAdminsError(null);
    try {
      setAdmins(await api<AdminAccountRow[]>("/admin/admins"));
    } catch (caught) {
      setAdminsError(describeError(caught));
    } finally {
      setAdminsLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const saveSettings = async (): Promise<void> => {
    if (!form) {
      return;
    }
    const heartbeat = numberInRange(form.heartbeat_sec, 60, 180);
    const offline = numberInRange(form.offline_tolerance_sec, 60, 1800);
    const grace = numberInRange(form.grace_submit_sec, 0, 600);
    const maxExit = numberInRange(form.max_exit_forced, 1, 10);
    const battery = numberInRange(form.min_battery_to_start, 0, 100);
    const backup = numberInRange(form.max_backup_token_per_sesi, 1, 10);
    if (
      heartbeat === null ||
      offline === null ||
      grace === null ||
      maxExit === null ||
      battery === null ||
      backup === null
    ) {
      toast.push("Periksa kembali nilai pengaturan. Ada angka di luar rentang.", "error");
      return;
    }
    setSaving(true);
    try {
      const data = await api<SettingsData>("/admin/settings", {
        method: "PUT",
        body: {
          heartbeat_sec: heartbeat,
          offline_tolerance_sec: offline,
          grace_submit_sec: grace,
          max_exit_forced: maxExit,
          min_battery_to_start: battery,
          max_backup_token_per_sesi: backup,
          strict_ca_block: form.strict_ca_block,
          strict_root_block: form.strict_root_block,
        },
      });
      setForm(toForm(data.settings));
      toast.push("Pengaturan disimpan. Berlaku sejak ujian berikutnya.", "success");
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setSaving(false);
    }
  };

  const deleteAdmin = async (): Promise<void> => {
    if (!deleteTarget) {
      return;
    }
    setWorking(true);
    try {
      await api(`/admin/admins/${deleteTarget.id}`, { method: "DELETE" });
      toast.push("Akun guru dihapus.", "success");
      setDeleteTarget(null);
      await loadAdmins();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setWorking(false);
    }
  };

  if (loading && !form) {
    return (
      <div className="flex justify-center py-16 text-text-2">
        <Spinner size={24} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Pengaturan"
        description="Atur perilaku ujian dan kelola akun guru. Perubahan pengaturan berlaku untuk ujian baru atau sesi berikutnya."
        actions={
          <Button variant="secondary" onClick={() => void loadSettings()} disabled={loading}>
            <Icon name="refresh" size={16} />
            Muat ulang
          </Button>
        }
      />

      {settingsError ? (
        <ErrorBanner
          className="mb-4"
          message={settingsError}
          onRetry={() => void loadSettings()}
        />
      ) : null}

      {form ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <Card className="p-4">
            <h2 className="text-[15px] font-semibold">Pengaturan ujian</h2>
            <p className="mt-0.5 text-xs text-text-2">
              Nilai dipakai server saat ujian berjalan.
            </p>
            <form
              className="mt-4 grid gap-4 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                void saveSettings();
              }}
            >
              <Field
                label="Jeda lapor perangkat (detik)"
                hint="Rentang 60–180 detik. Bawaan 90."
                htmlFor="set-heartbeat"
              >
                <Input
                  id="set-heartbeat"
                  type="number"
                  min={60}
                  max={180}
                  value={form.heartbeat_sec}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, heartbeat_sec: event.target.value } : current,
                    )
                  }
                  disabled={saving}
                />
              </Field>
              <Field
                label="Toleransi offline (detik)"
                hint="Rentang 60–1800 detik. Bawaan 300 (5 menit)."
                htmlFor="set-offline"
              >
                <Input
                  id="set-offline"
                  type="number"
                  min={60}
                  max={1800}
                  value={form.offline_tolerance_sec}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, offline_tolerance_sec: event.target.value } : current,
                    )
                  }
                  disabled={saving}
                />
              </Field>
              <Field
                label="Tenggang kirim saat offline (detik)"
                hint="Rentang 0–600 detik. Bawaan 120."
                htmlFor="set-grace"
              >
                <Input
                  id="set-grace"
                  type="number"
                  min={0}
                  max={600}
                  value={form.grace_submit_sec}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, grace_submit_sec: event.target.value } : current,
                    )
                  }
                  disabled={saving}
                />
              </Field>
              <Field
                label="Maksimal keluar paksa"
                hint="Rentang 1–10. Bawaan 3; ujian siswa terkunci setelah batas."
                htmlFor="set-exit"
              >
                <Input
                  id="set-exit"
                  type="number"
                  min={1}
                  max={10}
                  value={form.max_exit_forced}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, max_exit_forced: event.target.value } : current,
                    )
                  }
                  disabled={saving}
                />
              </Field>
              <Field
                label="Baterai minimum untuk mulai (%)"
                hint="Bawaan 20. Baterai di bawah 10% selalu diblokir."
                htmlFor="set-battery"
              >
                <Input
                  id="set-battery"
                  type="number"
                  min={0}
                  max={100}
                  value={form.min_battery_to_start}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, min_battery_to_start: event.target.value } : current,
                    )
                  }
                  disabled={saving}
                />
              </Field>
              <Field
                label="Maksimal token cadangan per ujian siswa"
                hint="Rentang 1–10. Bawaan 3."
                htmlFor="set-backup"
              >
                <Input
                  id="set-backup"
                  type="number"
                  min={1}
                  max={10}
                  value={form.max_backup_token_per_sesi}
                  onChange={(event) =>
                    setForm((current) =>
                      current
                        ? { ...current, max_backup_token_per_sesi: event.target.value }
                        : current,
                    )
                  }
                  disabled={saving}
                />
              </Field>
              <div className="space-y-3 sm:col-span-2">
                <label className="flex items-start gap-3 rounded-[8px] border border-border p-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-primary"
                    checked={form.strict_ca_block}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, strict_ca_block: event.target.checked } : current,
                      )
                    }
                    disabled={saving}
                  />
                  <span>
                    <span className="block text-[13px] font-medium">
                      Blokir sertifikat CA pengguna
                    </span>
                    <span className="block text-xs text-text-2">
                      Aplikasi menolak perangkat dengan sertifikat pihak ketiga (HttpCanary,
                      Reqable). Bawaan aktif.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-[8px] border border-border p-3">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-primary"
                    checked={form.strict_root_block}
                    onChange={(event) =>
                      setForm((current) =>
                        current ? { ...current, strict_root_block: event.target.checked } : current,
                      )
                    }
                    disabled={saving}
                  />
                  <span>
                    <span className="block text-[13px] font-medium">Blokir perangkat rooted</span>
                    <span className="block text-xs text-text-2">
                      Aplikasi menolak HP dengan akses root. Bawaan aktif.
                    </span>
                  </span>
                </label>
              </div>
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" loading={saving}>
                  Simpan pengaturan
                </Button>
              </div>
            </form>
          </Card>

          <div className="space-y-4">
            <Card className="p-4">
              <h2 className="text-[15px] font-semibold">Akun guru</h2>
              {!isOwner ? (
                <p className="mt-2 text-[12px] leading-5 text-text-2">
                  Hanya pemilik yang dapat melihat dan mengelola akun guru. Hubungi
                  pemilik sekolah bila perlu menambah akun guru.
                </p>
              ) : (
                <>
                  <div className="mt-3 flex items-center justify-between">
                    <p className="text-xs text-text-2">{admins.length} akun</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setEditingAdmin(null);
                        setEditorOpen(true);
                      }}
                    >
                      <Icon name="plus" size={14} />
                      Tambah
                    </Button>
                  </div>
                  {adminsError ? (
                    <p className="mt-2 rounded-[8px] bg-danger-bg px-3 py-2 text-[12px] text-danger-text">
                      {adminsError}
                    </p>
                  ) : adminsLoading ? (
                    <div className="flex justify-center py-6 text-text-2">
                      <Spinner size={18} />
                    </div>
                  ) : (
                    <div className="mt-2 divide-y divide-border">
                      {admins.map((row) => (
                        <div key={row.id} className="flex items-start justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium">{row.nama_display}</p>
                            <p className="text-[12px] text-text-2">
                              @{row.username} &middot; {adminRoleLabel(row.role)}
                            </p>
                            <p className="text-[12px] text-text-2">
                              Dibuat {formatDate(row.created_at)}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <Badge tone={row.role === "OWNER" ? "primary" : "neutral"}>
                              {adminRoleLabel(row.role)}
                            </Badge>
                            <div className="flex gap-0.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingAdmin(row);
                                  setEditorOpen(true);
                                }}
                              >
                                Ubah
                              </Button>
                              {row.id !== admin?.id ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-danger-text"
                                  onClick={() => setDeleteTarget(row)}
                                >
                                  Hapus
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </Card>

            <Card className="p-4">
              <h2 className="text-[15px] font-semibold">Hemat kuota &amp; keamanan</h2>
              <ul className="mt-2 space-y-2 text-[12px] leading-5 text-text-2">
                <li className="flex gap-2">
                  <Icon name="clock" size={14} />
                  Aplikasi dibuat hemat kuota server.
                </li>
                <li className="flex gap-2">
                  <Icon name="monitor" size={14} />
                  Data monitor diperbarui otomatis tiap {MONITOR_POLL_SEC} detik.
                </li>
                <li className="flex gap-2">
                  <Icon name="lock" size={14} />
                  Password guru disimpan sebagai hash; tautan formulir dienkripsi.
                </li>
                <li className="flex gap-2">
                  <Icon name="shield" size={14} />
                  Catatan aktivitas tidak dapat diubah dan otomatis dihapus setelah 90 hari.
                </li>
              </ul>
            </Card>
          </div>
        </div>
      ) : null}

      <AdminForm
        open={editorOpen}
        target={editingAdmin}
        onClose={() => setEditorOpen(false)}
        onSaved={(message) => {
          toast.push(message, "success");
          void loadAdmins();
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus akun guru?"
        description={`Akun @${deleteTarget?.username ?? ""} akan kehilangan akses. Pastikan masih ada minimal satu pemilik.`}
        confirmLabel="Hapus"
        tone="danger"
        loading={working}
        onConfirm={() => void deleteAdmin()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
