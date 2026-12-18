import { useCallback, useEffect, useState } from "react";
import type { ImportData, ImportRowResult, KelasRow, SiswaRow, SiswaStatus } from "@ujianku/shared";
import { buildCsv, parseCsv } from "@ujianku/shared";
import { api, describeError, RequestError } from "../lib/api";
import { useAuth } from "../lib/auth";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  NoticeBanner,
  PageHeader,
  Select,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";
import { focusFirstError, firstError, type FieldErrors } from "../lib/formErrors";

/** The server refuses edits while the student is in a running exam session. */
function describeSiswaError(error: unknown): string {
  if (error instanceof RequestError && error.code === "AKUN_SEDANG_UJIAN") {
    return "Siswa sedang mengerjakan ujian.";
  }
  return describeError(error);
}

/** Error keys that do not match the DOM id of their control. */
const SISWA_ID_MAP: Record<string, string> = {
  nama_display: "siswa-nama",
  kelas_id: "siswa-kelas",
};
const RESET_ID_MAP: Record<string, string> = {
  confirmPassword: "reset-password-confirm",
};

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
      focusFirstError(errors, "siswa-", SISWA_ID_MAP);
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
      setError(describeSiswaError(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={siswa ? "Ubah siswa" : "Tambah siswa"}
      description={
        siswa ? "Username tidak bisa diubah." : "Akun dipakai siswa untuk masuk ke aplikasi UjianKu."
      }
      onClose={onClose}
      dismissible={!saving}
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
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" htmlFor="siswa-username" error={fieldErrors.username} required>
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
              required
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
        <Field label="Nama tampilan" htmlFor="siswa-nama" error={fieldErrors.nama_display} required>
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
          <Field label="Kelas" htmlFor="siswa-kelas" error={fieldErrors.kelas_id} required>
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
        <p className="text-[12px] leading-5 text-text-2">
          Menonaktifkan akun mengeluarkan siswa dari aplikasi.
        </p>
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
      focusFirstError(errors, "reset-", RESET_ID_MAP);
      return;
    }
    if (!siswa) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api(`/admin/siswa/${siswa.id}`, { method: "PATCH", body: { password } });
      onSaved(`Password ${siswa.nama_display} direset.`);
      onClose();
    } catch (caught) {
      setError(describeSiswaError(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Reset password siswa"
      description={siswa ? `Akun @${siswa.username}.` : undefined}
      onClose={onClose}
      dismissible={!saving}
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
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Field label="Password baru" htmlFor="reset-password" error={fieldErrors.password} required>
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
          required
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
        <p className="text-[12px] leading-5 text-text-2">
          Siswa akan keluar dari aplikasi dan harus masuk kembali dengan password baru.
        </p>
      </form>
    </Modal>
  );
}

function ImportModal({
  open,
  isOwner,
  onClose,
  onImported,
}: {
  open: boolean;
  isOwner: boolean;
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  // Owner decision 18 Dec 2026: unknown majors/classes are only created from a
  // CSV row when the owner explicitly opts in for this import. Default off.
  const [buatKelasBaru, setBuatKelasBaru] = useState(false);

  useEffect(() => {
    if (open) {
      setCsv("");
      setFileName(null);
      setResult(null);
      setError(null);
      setProgress(null);
      setBuatKelasBaru(false);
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
            body: { csv: chunk, buat_kelas_baru: isOwner && buatKelasBaru },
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

  const resultColumns: ReadonlyArray<Column<ImportRowResult>> = [
    {
      key: "baris",
      header: "Baris",
      cell: (row) => <span className="tabular">{row.baris}</span>,
    },
    {
      key: "username",
      header: "Username",
      cell: (row) => <span className="font-mono">{row.username || "-"}</span>,
    },
    {
      key: "hasil",
      header: "Hasil",
      cell: (row) => (
        <span className={row.ok ? "text-success-text" : "text-danger-text"}>
          {row.ok ? "Berhasil" : row.pesan}
        </span>
      ),
    },
  ];

  return (
    <Modal
      open={open}
      title="Impor siswa dari CSV"
      description="Lima kolom dengan urutan tetap: username, password, nama_display, kelas, jurusan."
      onClose={onClose}
      dismissible={!uploading}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={uploading}>
            Tutup
          </Button>
          <Button onClick={() => void submit()} loading={uploading} disabled={!csv}>
            Impor
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <ErrorBanner message={error} /> : null}
        <div className="rounded-[8px] border border-border bg-surface p-3 text-[12px] leading-5 text-text-2">
          <p className="font-medium text-text">Contoh</p>
          <pre className="mt-1 overflow-x-auto font-mono text-[12px]">
{`username,password,nama_display,kelas,jurusan
farhan12,f4rh4n!!,Farhan Ramadhan,XI RPL 1,RPL
siti23,s1t1#Aja,Siti Nurhaliza,XI RPL 1,RPL`}
          </pre>
          <p className="mt-2">
            {isOwner
              ? "Jurusan boleh kosong. Kelas atau jurusan baru hanya dibuat bila opsi di bawah dicentang. Duplikat username ditolak per baris."
              : "Jurusan boleh kosong. Kelas atau jurusan yang belum ada harus ditambahkan pemilik lebih dulu. Duplikat username ditolak per baris."}
          </p>
        </div>
        {isOwner ? (
          <div className="rounded-[8px] border border-border bg-surface p-3">
            <label
              htmlFor="import-buat-kelas-baru"
              className="flex min-h-[44px] cursor-pointer items-start gap-3"
            >
              <input
                id="import-buat-kelas-baru"
                type="checkbox"
                className="mt-1 h-4 w-4 shrink-0 accent-primary"
                checked={buatKelasBaru}
                onChange={(event) => setBuatKelasBaru(event.target.checked)}
                disabled={uploading}
                aria-describedby="import-buat-kelas-baru-hint"
              />
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-text">
                  Buat kelas/jurusan baru bila belum ada
                </span>
                <span
                  id="import-buat-kelas-baru-hint"
                  className="mt-1 block text-[12px] leading-5 text-text-2"
                >
                  Bila tidak dicentang, baris dengan jurusan atau kelas yang belum ada ditolak dan
                  master data tidak berubah.
                </span>
              </span>
            </label>
          </div>
        ) : (
          <NoticeBanner
            tone="info"
            message="Master data baru (jurusan/kelas) hanya bisa ditambahkan pemilik. Baris dengan jurusan atau kelas yang belum ada akan ditolak."
          />
        )}
        <Field label="File CSV" htmlFor="import-file">
          <input
            id="import-file"
            type="file"
            accept=".csv,text/csv"
            className="block min-h-[44px] w-full rounded-[8px] border border-border bg-bg px-3 py-2 text-[13px] file:mr-3 file:rounded-[8px] file:border-0 file:bg-primary-subtle file:px-3 file:py-2 file:text-primary"
            onChange={(event) => void handleFile(event.target.files?.[0])}
            disabled={uploading}
          />
          <p className="mt-2 text-[12px] text-text-2">
            {fileName ? `Dipilih: ${fileName}` : "Belum ada file dipilih."}
          </p>
        </Field>
        {progress ? (
          <NoticeBanner
            tone="info"
            message={`Mengimpor ${progress.done} dari ${progress.total} baris...`}
          />
        ) : null}
        {result ? (
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <Badge tone="success">{result.berhasil} berhasil</Badge>
              <Badge tone={result.gagal > 0 ? "danger" : "neutral"}>{result.gagal} gagal</Badge>
              <span className="text-[12px] text-text-2">dari {result.total} baris</span>
            </div>
            <div className="scroll-thin mt-2 max-h-64 overflow-y-auto rounded-[8px] border border-border">
              <DataTable
                caption="Hasil impor siswa"
                rows={result.hasil}
                columns={resultColumns}
                rowKey={(row) => `${row.baris}-${row.username}`}
                card={(row) => (
                  <div className="flex items-start gap-3 px-3 py-2.5">
                    <span className="tabular mt-0.5 text-text-2">{row.baris}</span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-mono font-medium">{row.username || "-"}</p>
                      <p
                        className={`mt-1 break-words ${
                          row.ok ? "text-success-text" : "text-danger-text"
                        }`}
                      >
                        {row.ok ? "Berhasil" : row.pesan}
                      </p>
                    </div>
                  </div>
                )}
              />
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function SiswaPage() {
  const { admin } = useAuth();
  const toast = useToast();
  const isOwner = admin?.role === "OWNER";
  const [siswa, setSiswa] = useState<SiswaRow[]>([]);
  const [kelas, setKelas] = useState<KelasRow[]>([]);
  const [kelasError, setKelasError] = useState<string | null>(null);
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

  const loadKelas = useCallback((): void => {
    api<KelasRow[]>("/admin/kelas")
      .then((rows) => {
        setKelas(rows);
        setKelasError(null);
      })
      .catch((caught) => {
        setKelas([]);
        setKelasError(describeError(caught));
      });
  }, []);

  useEffect(() => {
    loadKelas();
  }, [loadKelas]);

  const refresh = (): void => {
    loadSiswa()
      .then((rows) => {
        setSiswa(rows);
        // A successful retry must clear the red "Coba lagi" banner.
        setError(null);
      })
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
      toast.push(describeSiswaError(caught), "error");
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
      toast.push(describeSiswaError(caught), "error");
    } finally {
      setWorking(false);
    }
  };

  const openCreate = (): void => {
    setEditing(null);
    setFormOpen(true);
  };

  const hasFilter = Boolean(q.trim() || kelasFilter || statusFilter);
  const resetFilters = (): void => {
    setQ("");
    setKelasFilter("");
    setStatusFilter("");
  };

  const actionsFor = (row: SiswaRow) => (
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
      <Button
        variant="ghost"
        size="sm"
        loading={togglingId === row.id}
        disabled={togglingId !== null && togglingId !== row.id}
        onClick={() => void toggleStatus(row)}
      >
        {row.status === "AKTIF" ? "Nonaktifkan" : "Aktifkan"}
      </Button>
      <Button variant="dangerGhost" size="sm" onClick={() => setDeleteTarget(row)}>
        Hapus
      </Button>
    </div>
  );

  const columns: ReadonlyArray<Column<SiswaRow>> = [
    {
      key: "nama",
      header: "Nama",
      cell: (row) => <p className="font-medium">{row.nama_display}</p>,
    },
    {
      key: "username",
      header: "Username",
      cell: (row) => <span className="font-mono text-[12px] text-text-2">@{row.username}</span>,
    },
    {
      key: "kelas",
      header: "Kelas",
      cell: (row) => (
        <span className="text-[12px] text-text-2">
          {row.kelas_nama} ({row.jurusan_kode})
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <Badge tone={row.status === "AKTIF" ? "success" : "neutral"}>
          {row.status === "AKTIF" ? "Aktif" : "Nonaktif"}
        </Badge>
      ),
    },
    { key: "aksi", header: "Aksi", align: "right", cell: actionsFor },
  ];

  return (
    <div>
      <PageHeader
        title="Kelola Siswa"
        description="Akun ujian siswa per kelas."
        actions={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Icon name="download" size={16} />
              Impor CSV
            </Button>
            <Button onClick={openCreate}>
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
              Cari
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

      <p className="mb-3 text-[12px] leading-5 text-text-2">
        Reset password dan nonaktifkan mengeluarkan siswa dari aplikasi. Siswa yang sedang ujian
        tidak bisa diubah.
      </p>

      {kelasError ? (
        <ErrorBanner className="mb-4" message={kelasError} onRetry={loadKelas} />
      ) : null}
      {error ? <ErrorBanner className="mb-4" message={error} onRetry={refresh} /> : null}

      {loading && siswa.length === 0 ? (
        <Card className="p-4">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-[8px] bg-surface" />
            ))}
          </div>
        </Card>
      ) : siswa.length === 0 ? (
        <Card>
          <EmptyState
            icon={hasFilter ? "search" : "students"}
            title={hasFilter ? "Tidak ada hasil untuk filter ini" : "Belum ada siswa"}
            description={
              hasFilter
                ? "Ubah kata kunci atau reset filter untuk melihat semua siswa."
                : isOwner
                  ? "Tambah satu per satu atau impor dari CSV."
                  : "Tambah siswa untuk kelas yang ditugaskan."
            }
            action={
              hasFilter ? (
                <Button variant="secondary" onClick={resetFilters}>
                  Reset filter
                </Button>
              ) : (
                <Button onClick={openCreate}>Tambah siswa</Button>
              )
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <DataTable
            caption="Daftar siswa"
            rows={siswa}
            columns={columns}
            rowKey={(row) => row.id}
            card={(row) => (
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium">{row.nama_display}</p>
                    <p className="truncate font-mono text-[12px] text-text-2">@{row.username}</p>
                  </div>
                  <Badge tone={row.status === "AKTIF" ? "success" : "neutral"}>
                    {row.status === "AKTIF" ? "Aktif" : "Nonaktif"}
                  </Badge>
                </div>
                <p className="mt-2 text-[12px] text-text-2">
                  {row.kelas_nama} ({row.jurusan_kode})
                </p>
                <div className="mt-3 border-t border-border pt-2">{actionsFor(row)}</div>
              </div>
            )}
          />
        </Card>
      )}
      <p className="mt-3 text-[12px] text-text-2">{siswa.length} akun.</p>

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
        isOwner={isOwner}
        onClose={() => setImportOpen(false)}
        onImported={(count) => {
          toast.push(`${count} siswa diimpor.`, "success");
          refresh();
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus akun siswa?"
        description={`Akun @${deleteTarget?.username ?? ""} akan dihapus permanen. Siswa yang sedang ujian tidak bisa dihapus.`}
        confirmLabel="Hapus"
        tone="danger"
        loading={working}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
