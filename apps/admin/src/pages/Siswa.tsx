import { useCallback, useEffect, useRef, useState } from "react";
import type { ImportData, ImportRowResult, KelasRow, SiswaRow, SiswaStatus } from "@ujianku/shared";
import { buildCsv, parseCsv } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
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
import { useIsDesktop } from "../lib/useMediaQuery";
import { focusFirstError, firstError, type FieldErrors } from "../lib/formErrors";

interface SiswaFormState {
  username: string;
  password: string;
  nama_display: string;
  kelas_id: string;
  status: SiswaStatus;
}

function SiswaForm({
  open,
  siswa,
  kelas,
  onClose,
  onSaved,
}: {
  open: boolean;
  siswa: SiswaRow | null;
  kelas: KelasRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<SiswaFormState>({
    username: "",
    password: "",
    nama_display: "",
    kelas_id: "",
    status: "AKTIF",
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setError(null);
    setFieldErrors({});
    setForm(
      siswa
        ? {
            username: siswa.username,
            password: "",
            nama_display: siswa.nama_display,
            kelas_id: String(siswa.kelas_id),
            status: siswa.status,
          }
        : {
            username: "",
            password: "",
            nama_display: "",
            kelas_id: kelas[0] ? String(kelas[0].id) : "",
            status: "AKTIF",
          },
    );
  }, [open, siswa, kelas]);

  const submit = async (): Promise<void> => {
    const errors: FieldErrors = {};
    if (!form.username.trim()) {
      errors.username = "Username wajib diisi.";
    }
    if (!siswa && form.password.length < 6) {
      errors.password = "Password minimal 6 karakter.";
    }
    if (!form.nama_display.trim()) {
      errors.nama_display = "Nama tampilan wajib diisi.";
    }
    if (!form.kelas_id) {
      errors.kelas_id = "Pilih kelas.";
    }
    setFieldErrors(errors);
    if (firstError(errors)) {
      setError(firstError(errors));
      focusFirstError(errors, "siswa-");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (siswa) {
        await api<SiswaRow>(`/admin/siswa/${siswa.id}`, {
          method: "PATCH",
          body: {
            nama_display: form.nama_display.trim(),
            kelas_id: Number(form.kelas_id),
            status: form.status,
          },
        });
        onSaved("Data siswa diperbarui.");
      } else {
        await api<SiswaRow>("/admin/siswa", {
          method: "POST",
          body: {
            username: form.username.trim(),
            password: form.password,
            nama_display: form.nama_display.trim(),
            kelas_id: Number(form.kelas_id),
            status: form.status,
          },
        });
        onSaved("Akun siswa dibuat.");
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
      title={siswa ? "Ubah akun siswa" : "Tambah akun siswa"}
      description={
        siswa
          ? "Username tidak bisa diubah. Gunakan menu reset password untuk mengganti password."
          : "Akun dipakai siswa untuk masuk ke aplikasi UjianKu."
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="siswa-form" loading={saving}>
            Simpan
          </Button>
        </>
      }
    >
      <form
        id="siswa-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" htmlFor="siswa-username" error={fieldErrors.username}>
            <Input
              id="siswa-username"
              value={form.username}
              onChange={(event) =>
                setForm((current) => ({ ...current, username: event.target.value }))
              }
              disabled={Boolean(siswa) || saving}
              autoCapitalize="none"
              autoCorrect="off"
              maxLength={32}
            />
          </Field>
          {!siswa ? (
            <Field
              label="Password"
              htmlFor="siswa-password"
              hint="Minimal 6 karakter."
              error={fieldErrors.password}
            >
              <Input
                id="siswa-password"
                type="password"
                value={form.password}
                onChange={(event) =>
                  setForm((current) => ({ ...current, password: event.target.value }))
                }
                disabled={saving}
                autoComplete="new-password"
              />
            </Field>
          ) : null}
        </div>
        <Field label="Nama tampilan" htmlFor="siswa-nama" error={fieldErrors.nama_display}>
          <Input
            id="siswa-nama"
            value={form.nama_display}
            onChange={(event) =>
              setForm((current) => ({ ...current, nama_display: event.target.value }))
            }
            disabled={saving}
            maxLength={80}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kelas" htmlFor="siswa-kelas" error={fieldErrors.kelas_id}>
            <Select
              id="siswa-kelas"
              value={form.kelas_id}
              onChange={(event) =>
                setForm((current) => ({ ...current, kelas_id: event.target.value }))
              }
              disabled={saving || kelas.length === 0}
            >
              {kelas.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.nama} ({item.jurusan_kode})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status akun" htmlFor="siswa-status">
            <Select
              id="siswa-status"
              value={form.status}
              onChange={(event) =>
                setForm((current) => ({ ...current, status: event.target.value as SiswaStatus }))
              }
              disabled={saving}
            >
              <option value="AKTIF">Aktif</option>
              <option value="NONAKTIF">Nonaktif</option>
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({
  open,
  siswa,
  onClose,
  onSaved,
}: {
  open: boolean;
  siswa: SiswaRow | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setPassword("");
      setConfirmPassword("");
      setError(null);
      setFieldErrors({});
    }
  }, [open]);

  const submit = async (): Promise<void> => {
    const errors: FieldErrors = {};
    if (password.length < 6) {
      errors.password = "Password minimal 6 karakter.";
    }
    if (password !== confirmPassword) {
      errors.confirmPassword = "Konfirmasi password tidak sama.";
    }
    setFieldErrors(errors);
    if (firstError(errors)) {
      setError(firstError(errors));
      focusFirstError(errors, "reset-");
      return;
    }
    if (!siswa) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api(`/admin/siswa/${siswa.id}`, { method: "PATCH", body: { password } });
      onSaved(`Password ${siswa.nama_display} berhasil direset.`);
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
      title="Reset password siswa"
      description={siswa ? `Untuk akun @${siswa.username}.` : undefined}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="reset-form" loading={saving}>
            Simpan password
          </Button>
        </>
      }
    >
      <form
        id="reset-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Field label="Password baru" htmlFor="reset-password" error={fieldErrors.password}>
          <Input
            id="reset-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            disabled={saving}
          />
        </Field>
        <Field
          label="Ulangi password baru"
          htmlFor="reset-password-confirm"
          error={fieldErrors.confirmPassword}
        >
          <Input
            id="reset-password-confirm"
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            disabled={saving}
          />
        </Field>
      </form>
    </Modal>
  );
}

function ImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setCsv("");
      setFileName(null);
      setResult(null);
      setError(null);
      setProgress(null);
    }
  }, [open]);

  const handleFile = async (file: File | undefined): Promise<void> => {
    if (!file) {
      return;
    }
    setError(null);
    setResult(null);
    try {
      const text = await file.text();
      setCsv(text);
      setFileName(file.name);
    } catch {
      setError("Gagal membaca file CSV.");
    }
  };

  const submit = async (): Promise<void> => {
    if (!csv.trim()) {
      setError("Pilih file CSV terlebih dahulu.");
      return;
    }
    let parsed: ReturnType<typeof parseCsv>;
    try {
      parsed = parseCsv(csv);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "File CSV tidak valid.");
      return;
    }
    const header = parsed.rows[0] ?? [];
    const expected = ["username", "password", "nama_display", "kelas", "jurusan"];
    if (header.length !== expected.length || expected.some((name, i) => header[i]?.trim() !== name)) {
      setError("Header CSV harus persis: username,password,nama_display,kelas,jurusan");
      return;
    }
    const rows = parsed.rows
      .slice(1)
      .filter((row) => row.some((cell) => cell.trim() !== ""));
    if (rows.length === 0) {
      setError("File CSV tidak berisi baris siswa.");
      return;
    }
    setUploading(true);
    setError(null);
    setResult(null);
    setProgress({ done: 0, total: rows.length });
    // Each row is sent separately: one PBKDF2 hash (30k iterations) plus a few
    // D1 queries fit inside the Workers free CPU/query budget, while a whole
    // class in one request does not.
    const aggregate: ImportRowResult[] = [];
    // Sequential: ensureJurusan/ensureKelas are check-then-insert, so parallel
    // rows for the same new class race and one loses with a misleading
    // "Username sudah dipakai".
    try {
      for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index] ?? [];
      const lineNumber = index + 2;
      const chunk = buildCsv(header, [row], { escapeFormulas: false });
      try {
        const data = await api<ImportData>("/admin/siswa/import", {
          method: "POST",
          body: { csv: chunk },
        });
        const first = data.hasil[0];
        aggregate.push(
          first
            ? { ...first, baris: lineNumber }
            : {
                baris: lineNumber,
                username: row[0] ?? "",
                ok: false,
                pesan: "Baris tidak diproses.",
              },
        );
      } catch (caught) {
        aggregate.push({
          baris: lineNumber,
          username: row[0] ?? "",
          ok: false,
          pesan: describeError(caught),
        });
      }
      setProgress({ done: index + 1, total: rows.length });
    }
    const data: ImportData = {
      total: aggregate.length,
      berhasil: aggregate.filter((row) => row.ok).length,
      gagal: aggregate.filter((row) => !row.ok).length,
      hasil: aggregate,
    };
    setResult(data);
    if (data.berhasil > 0) {
      onImported(data.berhasil);
    }
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setUploading(false);
      setProgress(null);
    }
  };

  return (
    <Modal
      open={open}
      title="Impor siswa dari CSV"
      description="Lima kolom wajib dengan urutan tetap: username, password, nama_display, kelas, jurusan. Tulis judul kolom persis seperti itu — nama siswa memakai judul nama_display."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={uploading}>
            Tutup
          </Button>
          <Button onClick={() => void submit()} loading={uploading} disabled={!csv}>
            Impor sekarang
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <ErrorBanner message={error} /> : null}
        <div className="rounded-[8px] border border-border bg-surface p-3 text-[12px] leading-5 text-text-2">
          <p className="font-medium text-text">Contoh format</p>
          <pre className="mt-1 overflow-x-auto font-mono text-[12px]">
{`username,password,nama_display,kelas,jurusan
farhan12,f4rh4n!!,Farhan Ramadhan,XI RPL 1,RPL
siti23,s1t1#Aja,Siti Nurhaliza,XI RPL 1,RPL`}
          </pre>
          <p className="mt-2">
            Kelas baru otomatis dibuat jika belum ada. Jurusan boleh kosong untuk SMA. Duplikat
            username ditolak per baris.
          </p>
        </div>
        <Field label="File CSV" htmlFor="import-file">
          <input
            id="import-file"
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="block min-h-[44px] w-full rounded-[8px] border border-border bg-bg px-3 py-2.5 text-[15px] file:mr-3 file:rounded-[8px] file:border-0 file:bg-primary-subtle file:px-3 file:py-1.5 file:text-primary"
            onChange={(event) => void handleFile(event.target.files?.[0])}
            disabled={uploading}
          />
          <p className="mt-1.5 text-xs text-text-2">
            {fileName ? `Dipilih: ${fileName}` : "Belum ada file dipilih."}
          </p>
        </Field>
        {progress ? (
          <div
            role="status"
            className="rounded-[8px] border border-primary-border bg-primary-subtle px-3 py-2 text-[12px] text-primary"
          >
            Mengimpor {progress.done} dari {progress.total} baris...
          </div>
        ) : null}
        {result ? (
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[15px]">
              <Badge tone="success">{result.berhasil} berhasil</Badge>
              <Badge tone={result.gagal > 0 ? "danger" : "neutral"}>{result.gagal} gagal</Badge>
              <span className="text-xs text-text-2">dari {result.total} baris</span>
            </div>
            <div className="scroll-thin mt-2 max-h-64 overflow-y-auto rounded-[8px] border border-border">
              <table className="w-full text-left text-[12px]">
                <thead className="table-head">
                  <tr>
                    <th className="px-2 py-1.5">Baris</th>
                    <th className="px-2 py-1.5">Username</th>
                    <th className="px-2 py-1.5">Hasil</th>
                  </tr>
                </thead>
                <tbody>
                  {result.hasil.map((row) => (
                    <tr key={`${row.baris}-${row.username}`} className="table-row">
                      <td className="px-2 py-1.5">{row.baris}</td>
                      <td className="px-2 py-1.5 font-mono">{row.username || "-"}</td>
                      <td className="px-2 py-1.5">
                        <span className={row.ok ? "text-success-text" : "text-danger-text"}>
                          {row.ok ? "Berhasil" : row.pesan}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function SiswaPage() {
  const isDesktop = useIsDesktop();
  const toast = useToast();
  const [siswa, setSiswa] = useState<SiswaRow[]>([]);
  const [kelas, setKelas] = useState<KelasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [kelasFilter, setKelasFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SiswaRow | null>(null);
  const [resetTarget, setResetTarget] = useState<SiswaRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SiswaRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const loadSiswa = useCallback(async () => {
    const params = new URLSearchParams();
    if (q.trim()) {
      params.set("q", q.trim());
    }
    if (kelasFilter) {
      params.set("kelas_id", kelasFilter);
    }
    if (statusFilter) {
      params.set("status", statusFilter);
    }
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return api<SiswaRow[]>(`/admin/siswa${suffix}`);
  }, [q, kelasFilter, statusFilter]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      loadSiswa()
        .then((rows) => {
          if (!cancelled) {
            setSiswa(rows);
            setError(null);
          }
        })
        .catch((caught) => {
          if (!cancelled) {
            setError(describeError(caught));
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loadSiswa]);

  useEffect(() => {
    api<KelasRow[]>("/admin/kelas")
      .then(setKelas)
      .catch(() => setKelas([]));
  }, []);

  const refresh = (): void => {
    loadSiswa()
      .then(setSiswa)
      .catch((caught) => toast.push(describeError(caught), "error"));
  };

  const toggleStatus = async (row: SiswaRow): Promise<void> => {
    if (togglingId !== null) {
      return;
    }
    setTogglingId(row.id);
    try {
      const next: SiswaStatus = row.status === "AKTIF" ? "NONAKTIF" : "AKTIF";
      await api(`/admin/siswa/${row.id}`, { method: "PATCH", body: { status: next } });
      toast.push(
        next === "AKTIF" ? `${row.nama_display} diaktifkan.` : `${row.nama_display} dinonaktifkan.`,
        "success",
      );
      refresh();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget) {
      return;
    }
    setWorking(true);
    try {
      await api(`/admin/siswa/${deleteTarget.id}`, { method: "DELETE" });
      toast.push("Akun siswa dihapus.", "success");
      setDeleteTarget(null);
      refresh();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setWorking(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Kelola Siswa"
        description="Akun ujian siswa, impor CSV, reset password, dan status akun."
        actions={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Icon name="download" size={16} />
              Impor CSV
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Icon name="plus" size={16} />
              Tambah siswa
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_180px_150px]">
          <div>
            <label className="label" htmlFor="cari-siswa">
              Cari siswa
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-2">
                <Icon name="search" size={16} />
              </span>
              <Input
                id="cari-siswa"
                className="pl-9"
                value={q}
                onChange={(event) => setQ(event.target.value)}
                aria-label="Cari nama atau username siswa"
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="filter-kelas">
              Kelas
            </label>
            <Select
              id="filter-kelas"
              value={kelasFilter}
              onChange={(event) => setKelasFilter(event.target.value)}
            >
              <option value="">Semua kelas</option>
              {kelas.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.nama}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="filter-status">
              Status
            </label>
            <Select
              id="filter-status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">Semua status</option>
              <option value="AKTIF">Aktif</option>
              <option value="NONAKTIF">Nonaktif</option>
            </Select>
          </div>
        </div>
      </Card>

      {error ? (
        <ErrorBanner className="mb-4" message={error} onRetry={refresh} />
      ) : null}

      {loading && siswa.length === 0 ? (
        <div className="flex justify-center py-16 text-text-2">
          <Spinner size={24} />
        </div>
      ) : siswa.length === 0 ? (
        <Card>
          <EmptyState
            icon="students"
            title="Belum ada siswa"
            description="Tambahkan akun satu per satu atau impor banyak siswa sekaligus dari file CSV."
            action={
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setImportOpen(true)}>
                  Impor CSV
                </Button>
                <Button
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  Tambah siswa
                </Button>
              </div>
            }
          />
        </Card>
      ) : isDesktop ? (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[15px]">
                <thead className="table-head">
                  <tr>
                    <th className="px-4 py-2.5">Nama</th>
                    <th className="px-4 py-2.5">Username</th>
                    <th className="px-4 py-2.5">Kelas</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {siswa.map((row) => (
                    <tr key={row.id} className="table-row">
                      <td className="px-4 py-2.5 font-medium">{row.nama_display}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-text-2">@{row.username}</td>
                      <td className="px-4 py-2.5 text-xs text-text-2">
                        {row.kelas_nama}
                        <span className="ml-1 text-text-2">({row.jurusan_kode})</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={row.status === "AKTIF" ? "success" : "neutral"}>
                          {row.status === "AKTIF" ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap justify-end gap-1">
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
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setResetTarget(row)}
                          >
                            Reset password
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={togglingId === row.id}
                            onClick={() => void toggleStatus(row)}
                          >
                            {row.status === "AKTIF" ? "Nonaktifkan" : "Aktifkan"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger-text hover:bg-danger-bg hover:text-danger-text"
                            onClick={() => setDeleteTarget(row)}
                          >
                            Hapus
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {siswa.map((row) => (
              <Card key={row.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-medium">{row.nama_display}</p>
                    <p className="font-mono text-[12px] text-text-2">@{row.username}</p>
                  </div>
                  <Badge tone={row.status === "AKTIF" ? "success" : "neutral"}>
                    {row.status === "AKTIF" ? "Aktif" : "Nonaktif"}
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-text-2">{row.kelas_nama}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditing(row);
                      setFormOpen(true);
                    }}
                  >
                    Ubah
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setResetTarget(row)}>
                    Reset password
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={togglingId === row.id}
                    disabled={togglingId !== null}
                    onClick={() => void toggleStatus(row)}
                  >
                    {row.status === "AKTIF" ? "Nonaktifkan" : "Aktifkan"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-text"
                    onClick={() => setDeleteTarget(row)}
                  >
                    Hapus
                  </Button>
                </div>
              </Card>
            ))}
          </div>
      )}
      <p className="mt-3 text-xs text-text-2">{siswa.length} akun ditampilkan.</p>

      <SiswaForm
        open={formOpen}
        siswa={editing}
        kelas={kelas}
        onClose={() => setFormOpen(false)}
        onSaved={(message) => {
          toast.push(message, "success");
          refresh();
        }}
      />
      <ResetPasswordModal
        open={resetTarget !== null}
        siswa={resetTarget}
        onClose={() => setResetTarget(null)}
        onSaved={(message) => toast.push(message, "success")}
      />
      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(count) => {
          toast.push(`${count} siswa berhasil diimpor.`, "success");
          refresh();
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus akun siswa?"
        description={`Akun @${deleteTarget?.username ?? ""} akan dihapus. Jika siswa sudah punya riwayat ujian, nonaktifkan akunnya agar riwayat tetap utuh.`}
        confirmLabel="Hapus"
        tone="danger"
        loading={working}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
