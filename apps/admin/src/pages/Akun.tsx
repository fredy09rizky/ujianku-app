import { useCallback, useEffect, useState } from "react";
import type { AdminAccountRow, KelasRow } from "@ujianku/shared";
import { ADMIN_PASSWORD_MIN_LENGTH, adminPasswordProblem } from "@ujianku/shared";
import {
  createAdminAccount,
  deleteAdminAccount,
  describeError,
  listAdminAccounts,
  updateAdminAccount,
  api,
} from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/format";
import { focusFirstError, firstError, type FieldErrors } from "../lib/formErrors";
import {
  Button,
  Card,
  CheckboxList,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  NoticeBanner,
  PageHeader,
  SegmentedControl,
  Spinner,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";
import { AccountStatusBadge, RoleBadge } from "../components/badges";
import { ChangePasswordModal } from "../components/ChangePasswordModal";

function kelasSummary(row: AdminAccountRow): string {
  if (row.role === "OWNER") {
    return "Semua kelas";
  }
  return row.kelas_nama.length > 0 ? row.kelas_nama.join(", ") : "-";
}

function GuruForm({
  open,
  target,
  kelas,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: AdminAccountRow | null;
  kelas: KelasRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [username, setUsername] = useState("");
  const [nama, setNama] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<AdminAccountRow["status"]>("AKTIF");
  const [kelasIds, setKelasIds] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setUsername(target?.username ?? "");
    setNama(target?.nama_display ?? "");
    setPassword("");
    setStatus(target?.status ?? "AKTIF");
    setKelasIds(target?.kelas_ids ?? []);
    setError(null);
    setFieldErrors({});
  }, [open, target]);

  const toggleKelas = (id: number): void => {
    setKelasIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const submit = async (): Promise<void> => {
    const errors: FieldErrors = {};
    if (!target) {
      if (username.trim().length < 3) {
        errors.username = "Username minimal 3 karakter.";
      } else if (!/^[A-Za-z0-9._-]+$/.test(username.trim())) {
        errors.username = "Username hanya huruf, angka, titik, garis bawah, dan strip.";
      }
      // Keep the client rule identical to the server's admin password policy.
      const passwordProblem = adminPasswordProblem(password, username);
      if (passwordProblem) {
        errors.password = passwordProblem;
      }
    }
    if (!nama.trim()) {
      errors.nama = "Nama wajib diisi.";
    }
    if (kelasIds.length === 0) {
      errors.kelas_ids = "Pilih minimal satu kelas.";
    }
    setFieldErrors(errors);
    if (firstError(errors)) {
      focusFirstError(errors, "guru-", { kelas_ids: "guru-kelas" });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (target) {
        await updateAdminAccount(target.id, {
          nama_display: nama.trim(),
          status,
          kelas_ids: kelasIds,
        });
        onSaved("Akun guru diperbarui.");
      } else {
        await createAdminAccount({
          username: username.trim(),
          password,
          nama_display: nama.trim(),
          kelas_ids: kelasIds,
        });
        onSaved("Akun guru dibuat.");
      }
      onClose();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setPassword("");
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={target ? "Ubah guru" : "Tambah guru"}
      description={
        target
          ? "Guru hanya melihat siswa dan ujian di kelas yang dipilih."
          : "Akun guru baru hanya bisa masuk setelah dibuat di sini."
      }
      onClose={onClose}
      dismissible={!saving}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="guru-form" loading={saving}>
            Simpan
          </Button>
        </>
      }
    >
      <form
        id="guru-form"
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" htmlFor="guru-username" error={fieldErrors.username} required={!target}>
            <Input
              id="guru-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={Boolean(target) || saving}
              autoCapitalize="none"
              autoCorrect="off"
              maxLength={32}
            />
          </Field>
          <Field label="Nama" htmlFor="guru-nama" error={fieldErrors.nama} required>
            <Input
              id="guru-nama"
              value={nama}
              onChange={(event) => setNama(event.target.value)}
              disabled={saving}
              maxLength={80}
            />
          </Field>
        </div>
        {!target ? (
          <Field
            label="Password"
            htmlFor="guru-password"
            hint={`Minimal ${ADMIN_PASSWORD_MIN_LENGTH} karakter; jangan memuat username.`}
            error={fieldErrors.password}
            required
          >
            <Input
              id="guru-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={saving}
              autoComplete="new-password"
            />
          </Field>
        ) : (
          <SegmentedControl
            label="Status akun"
            hint="Nonaktif memblokir login dan memutus sesi guru."
            value={status}
            options={[
              { value: "AKTIF" as const, label: "Aktif" },
              { value: "NONAKTIF" as const, label: "Nonaktif" },
            ]}
            onChange={setStatus}
            disabled={saving}
          />
        )}
        <Field
          group
          id="guru-kelas"
          label="Kelas"
          hint="Menentukan data yang bisa dilihat guru."
          error={fieldErrors.kelas_ids}
          required
        >
          <CheckboxList
            options={kelas.map((item) => ({
              id: item.id,
              label: item.nama,
              caption: item.jurusan_kode,
            }))}
            selected={kelasIds}
            onChange={toggleKelas}
            disabled={saving || kelas.length === 0}
            emptyText="Belum ada kelas. Buat kelas terlebih dahulu."
          />
        </Field>
      </form>
    </Modal>
  );
}

function ResetGuruPassword({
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
  const [password, setPassword] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setPassword("");
      setKonfirmasi("");
      setError(null);
      setFieldErrors({});
    }
  }, [open]);

  const submit = async (): Promise<void> => {
    if (!target) {
      return;
    }
    const errors: FieldErrors = {};
    const passwordProblem = adminPasswordProblem(password, target.username);
    if (passwordProblem) {
      errors.password = passwordProblem;
    }
    if (password !== konfirmasi) {
      errors.konfirmasi = "Konfirmasi password tidak sama.";
    }
    setFieldErrors(errors);
    if (firstError(errors)) {
      focusFirstError(errors, "guru-pw-");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateAdminAccount(target.id, { password });
      onSaved(`Password ${target.nama_display} direset.`);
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
      title="Reset password guru"
      description={target ? `Akun @${target.username}.` : undefined}
      onClose={onClose}
      dismissible={!saving}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="guru-pw-form" loading={saving}>
            Simpan password
          </Button>
        </>
      }
    >
      <form
        id="guru-pw-form"
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Field
          label="Password baru"
          htmlFor="guru-pw-password"
          hint={`Minimal ${ADMIN_PASSWORD_MIN_LENGTH} karakter; jangan memuat username.`}
          error={fieldErrors.password}
          required
        >
          <Input
            id="guru-pw-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            disabled={saving}
          />
        </Field>
        <Field label="Ulangi password baru" htmlFor="guru-pw-konfirmasi" error={fieldErrors.konfirmasi} required>
          <Input
            id="guru-pw-konfirmasi"
            type="password"
            value={konfirmasi}
            onChange={(event) => setKonfirmasi(event.target.value)}
            autoComplete="new-password"
            disabled={saving}
          />
        </Field>
        <p className="text-[12px] leading-5 text-text-2">
          Guru akan keluar dari perangkat yang sedang dipakai dan harus masuk kembali.
        </p>
      </form>
    </Modal>
  );
}

export function AkunPage() {
  const { admin } = useAuth();
  const toast = useToast();
  const [accounts, setAccounts] = useState<AdminAccountRow[]>([]);
  const [kelas, setKelas] = useState<KelasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAccountRow | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminAccountRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminAccountRow | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accountRows, kelasRows] = await Promise.all([
        listAdminAccounts(),
        api<KelasRow[]>("/admin/kelas"),
      ]);
      setAccounts(accountRows);
      setKelas(kelasRows);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget) {
      return;
    }
    setWorking(true);
    try {
      await deleteAdminAccount(deleteTarget.id);
      toast.push("Akun guru dihapus.", "success");
      setDeleteTarget(null);
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setWorking(false);
    }
  };

  const guruAccounts = accounts.filter((row) => row.role === "ADMIN");

  const actionsFor = (row: AdminAccountRow) => {
    if (row.role === "OWNER" || row.id === admin?.id) {
      // No action targets an owner (or yourself), so the dash needs a meaning a
      // screen reader can read instead of a bare "-".
      return (
        <span className="text-[12px] text-text-3" aria-label="Tidak tersedia">
          &ndash;
        </span>
      );
    }
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setEditing(row);
            setFormOpen(true);
          }}
        >
          Ubah
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setResetTarget(row)}>
          Reset password
        </Button>
        <Button variant="dangerGhost" size="sm" onClick={() => setDeleteTarget(row)}>
          Hapus
        </Button>
      </div>
    );
  };

  const columns: ReadonlyArray<Column<AdminAccountRow>> = [
    {
      key: "akun",
      header: "Akun",
      cell: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{row.nama_display}</p>
          <p className="truncate font-mono text-[12px] text-text-2">@{row.username}</p>
        </div>
      ),
    },
    { key: "peran", header: "Peran", cell: (row) => <RoleBadge role={row.role} /> },
    {
      key: "status",
      header: "Status",
      cell: (row) => <AccountStatusBadge status={row.status} />,
    },
    {
      key: "kelas",
      header: "Kelas",
      cell: (row) => (
        <span className="block max-w-[240px] truncate text-[12px] text-text-2">
          {kelasSummary(row)}
        </span>
      ),
    },
    {
      key: "dibuat",
      header: "Dibuat",
      cell: (row) => (
        <span className="tabular whitespace-nowrap text-[12px] text-text-2">
          {formatDate(row.created_at)}
        </span>
      ),
    },
    { key: "aksi", header: "Aksi", align: "right", cell: actionsFor },
  ];

  return (
    <div>
      <PageHeader
        title="Akun"
        description="Akun pemilik dan guru. Kelas menentukan data yang terlihat oleh guru."
        actions={
          <>
            <Button variant="secondary" onClick={() => setPasswordOpen(true)}>
              <Icon name="key" size={16} />
              Ubah password saya
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Icon name="plus" size={16} />
              Tambah guru
            </Button>
          </>
        }
      />

      {error ? <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} /> : null}

      <NoticeBanner
        className="mb-4"
        tone="info"
        message="Akun pemilik tidak bisa diubah dari halaman ini."
      />

      {loading && accounts.length === 0 ? (
        <div className="flex justify-center py-16 text-text-2">
          <Spinner size={24} />
        </div>
      ) : accounts.length === 0 ? (
        <Card>
          <EmptyState
            icon="user"
            title={error ? "Data akun gagal dimuat" : "Belum ada akun"}
            description={
              error
                ? "Muat ulang halaman untuk mencoba lagi."
                : "Tambahkan akun guru untuk mulai mengelola kelas."
            }
            action={<Button onClick={() => void load()}>Muat ulang</Button>}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <DataTable
            caption="Daftar akun admin"
            rows={accounts}
            columns={columns}
            rowKey={(row) => row.id}
            card={(row) => (
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium">{row.nama_display}</p>
                    <p className="truncate font-mono text-[12px] text-text-2">@{row.username}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <RoleBadge role={row.role} />
                    <AccountStatusBadge status={row.status} />
                  </div>
                </div>
                <p className="mt-2 text-[12px] leading-5 text-text-2">
                  Kelas: {kelasSummary(row)}
                </p>
                <p className="text-[12px] text-text-2">Dibuat {formatDate(row.created_at)}</p>
                <div className="mt-3 border-t border-border pt-2">{actionsFor(row)}</div>
              </div>
            )}
          />
        </Card>
      )}

      <p className="mt-3 text-[12px] text-text-2">
        {accounts.length} akun &middot; {guruAccounts.length} guru
      </p>

      <GuruForm
        open={formOpen}
        target={editing}
        kelas={kelas}
        onClose={() => setFormOpen(false)}
        onSaved={(message) => {
          toast.push(message, "success");
          void load();
        }}
      />
      <ResetGuruPassword
        open={resetTarget !== null}
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onSaved={(message) => toast.push(message, "success")}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus akun guru?"
        description={`Akun @${deleteTarget?.username ?? ""} akan dihapus permanen. Akun yang punya riwayat ujian atau token cadangan tidak bisa dihapus; nonaktifkan saja.`}
        confirmLabel="Hapus"
        tone="danger"
        loading={working}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}
