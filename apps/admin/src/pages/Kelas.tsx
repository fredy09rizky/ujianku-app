import { useCallback, useEffect, useState } from "react";
import type { JurusanRow, KelasRow } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { useAuth } from "../lib/auth";
import {
  Badge,
  Button,
  Card,
  CardHeader,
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
  Spinner,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";
import { focusFirstError, firstError, type FieldErrors } from "../lib/formErrors";

/** Error keys that do not match the DOM id of their control. */
const KELAS_ID_MAP: Record<string, string> = {
  jurusan_id: "kelas-jurusan",
};

interface EditorState {
  kind: "jurusan" | "kelas";
  jurusan: JurusanRow | null;
  kelas: KelasRow | null;
}

function JurusanEditor({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: JurusanRow | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [kode, setKode] = useState("");
  const [nama, setNama] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setKode(target?.kode ?? "");
      setNama(target?.nama ?? "");
      setError(null);
      setFieldErrors({});
    }
  }, [open, target]);

  const submit = async (): Promise<void> => {
    const errors: FieldErrors = {};
    if (kode.trim().length < 2) {
      errors.kode = "Kode jurusan minimal 2 karakter.";
    }
    if (!nama.trim()) {
      errors.nama = "Nama jurusan wajib diisi.";
    }
    setFieldErrors(errors);
    if (firstError(errors)) {
      focusFirstError(errors, "jurusan-");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (target) {
        await api(`/admin/jurusan/${target.id}`, {
          method: "PATCH",
          body: { kode: kode.trim().toUpperCase(), nama: nama.trim() },
        });
        onSaved("Jurusan diperbarui.");
      } else {
        await api("/admin/jurusan", {
          method: "POST",
          body: { kode: kode.trim().toUpperCase(), nama: nama.trim() },
        });
        onSaved("Jurusan ditambahkan.");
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
      title={target ? "Ubah jurusan" : "Tambah jurusan"}
      description="Jurusan mengelompokkan kelas."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="jurusan-form" loading={saving}>
            Simpan
          </Button>
        </>
      }
    >
      <form
        id="jurusan-form"
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Field
          label="Kode jurusan"
          htmlFor="jurusan-kode"
          hint="Contoh: RPL, TKJ, AKL."
          error={fieldErrors.kode}
          required
        >
          <Input
            id="jurusan-kode"
            value={kode}
            onChange={(event) => setKode(event.target.value)}
            maxLength={12}
            autoCapitalize="characters"
            disabled={saving}
          />
        </Field>
        <Field label="Nama jurusan" htmlFor="jurusan-nama" error={fieldErrors.nama} required>
          <Input
            id="jurusan-nama"
            value={nama}
            onChange={(event) => setNama(event.target.value)}
            maxLength={80}
            disabled={saving}
          />
        </Field>
      </form>
    </Modal>
  );
}

function KelasEditor({
  open,
  target,
  jurusan,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: KelasRow | null;
  jurusan: JurusanRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [nama, setNama] = useState("");
  const [tingkat, setTingkat] = useState("10");
  const [jurusanId, setJurusanId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setNama(target?.nama ?? "");
      setTingkat(String(target?.tingkat ?? 10));
      setJurusanId(String(target?.jurusan_id ?? jurusan[0]?.id ?? ""));
      setError(null);
      setFieldErrors({});
    }
  }, [open, target, jurusan]);

  const submit = async (): Promise<void> => {
    const errors: FieldErrors = {};
    if (!nama.trim()) {
      errors.nama = "Nama kelas wajib diisi.";
    }
    if (!jurusanId) {
      errors.jurusan_id = "Pilih jurusan.";
    }
    setFieldErrors(errors);
    if (firstError(errors)) {
      focusFirstError(errors, "kelas-", KELAS_ID_MAP);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = {
        nama: nama.trim(),
        tingkat: Number(tingkat),
        jurusan_id: Number(jurusanId),
      };
      if (target) {
        await api(`/admin/kelas/${target.id}`, { method: "PATCH", body });
        onSaved("Kelas diperbarui.");
      } else {
        await api("/admin/kelas", { method: "POST", body });
        onSaved("Kelas ditambahkan.");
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
      title={target ? "Ubah kelas" : "Tambah kelas"}
      description="Nama kelas tampil di aplikasi siswa dan laporan."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="kelas-form" loading={saving}>
            Simpan
          </Button>
        </>
      }
    >
      <form
        id="kelas-form"
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Field label="Nama kelas" htmlFor="kelas-nama" hint="Contoh: XI RPL 1." error={fieldErrors.nama} required>
          <Input
            id="kelas-nama"
            value={nama}
            onChange={(event) => setNama(event.target.value)}
            maxLength={80}
            disabled={saving}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tingkat" htmlFor="kelas-tingkat">
            <Select
              id="kelas-tingkat"
              value={tingkat}
              onChange={(event) => setTingkat(event.target.value)}
              disabled={saving}
            >
              <option value="10">10</option>
              <option value="11">11</option>
              <option value="12">12</option>
            </Select>
          </Field>
          <Field label="Jurusan" htmlFor="kelas-jurusan" error={fieldErrors.jurusan_id} required>
            <Select
              id="kelas-jurusan"
              value={jurusanId}
              onChange={(event) => setJurusanId(event.target.value)}
              disabled={saving || jurusan.length === 0}
            >
              {jurusan.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.nama} ({item.kode})
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

export function KelasPage() {
  const { admin } = useAuth();
  const toast = useToast();
  const isOwner = admin?.role === "OWNER";
  const [jurusan, setJurusan] = useState<JurusanRow[]>([]);
  const [kelas, setKelas] = useState<KelasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [deleteState, setDeleteState] = useState<{
    kind: "jurusan" | "kelas";
    id: number;
    nama: string;
  } | null>(null);
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // A guru only needs assigned classes; /admin/jurusan is owner data.
      if (isOwner) {
        const [jurusanRows, kelasRows] = await Promise.all([
          api<JurusanRow[]>("/admin/jurusan"),
          api<KelasRow[]>("/admin/kelas"),
        ]);
        setJurusan(jurusanRows);
        setKelas(kelasRows);
      } else {
        setJurusan([]);
        setKelas(await api<KelasRow[]>("/admin/kelas"));
      }
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmDelete = async (): Promise<void> => {
    if (!deleteState) {
      return;
    }
    setWorking(true);
    try {
      await api(
        deleteState.kind === "jurusan"
          ? `/admin/jurusan/${deleteState.id}`
          : `/admin/kelas/${deleteState.id}`,
        { method: "DELETE" },
      );
      toast.push(deleteState.kind === "jurusan" ? "Jurusan dihapus." : "Kelas dihapus.", "success");
      setDeleteState(null);
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setWorking(false);
    }
  };

  const columns: ReadonlyArray<Column<KelasRow>> = [
    { key: "nama", header: "Kelas", cell: (row) => <p className="font-medium">{row.nama}</p> },
    {
      key: "tingkat",
      header: "Tingkat",
      cell: (row) => <span className="tabular text-[12px] text-text-2">{row.tingkat}</span>,
    },
    {
      key: "jurusan",
      header: "Jurusan",
      cell: (row) => (
        <span className="text-[12px] text-text-2">
          {row.jurusan_kode} &middot; {row.jurusan_nama}
        </span>
      ),
    },
    {
      key: "siswa",
      header: "Siswa",
      cell: (row) => (
        <Badge tone={row.jumlah_siswa > 0 ? "primary" : "neutral"}>{row.jumlah_siswa}</Badge>
      ),
    },
    ...(isOwner
      ? [
          {
            key: "aksi",
            header: "Aksi",
            align: "right" as const,
            cell: (row: KelasRow) => (
              <div className="flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: row })}
                >
                  Ubah
                </Button>
                <Button
                  variant="dangerGhost"
                  size="sm"
                  onClick={() => setDeleteState({ kind: "kelas", id: row.id, nama: row.nama })}
                >
                  Hapus
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Kelas & Jurusan"
        description={isOwner ? "Struktur kelas sekolah." : "Kelas yang ditugaskan kepadamu."}
        actions={
          <>
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              <Icon name="refresh" size={16} />
              Muat ulang
            </Button>
            {isOwner ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => setEditor({ kind: "jurusan", jurusan: null, kelas: null })}
                >
                  <Icon name="plus" size={16} />
                  Tambah jurusan
                </Button>
                <Button onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: null })}>
                  <Icon name="plus" size={16} />
                  Tambah kelas
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {!isOwner ? (
        <NoticeBanner
          className="mb-4"
          tone="info"
          message="Hanya pemilik yang dapat mengubah jurusan dan kelas."
        />
      ) : null}

      {error ? <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} /> : null}

      {loading && jurusan.length === 0 && kelas.length === 0 ? (
        <div className="flex justify-center py-16 text-text-2">
          <Spinner size={24} />
        </div>
      ) : (
        <div className={isOwner ? "grid gap-4 lg:grid-cols-[340px_1fr]" : "grid gap-4"}>
          {isOwner ? (
          <Card className="overflow-hidden">
            <CardHeader
              title="Jurusan"
              description={`${jurusan.length} jurusan`}
              actions={
                isOwner ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditor({ kind: "jurusan", jurusan: null, kelas: null })}
                  >
                    <Icon name="plus" size={14} />
                    Tambah jurusan
                  </Button>
                ) : undefined
              }
            />
            {jurusan.length === 0 ? (
              <EmptyState
                icon="classes"
                title="Belum ada jurusan"
                description={isOwner ? "Tambahkan jurusan sebelum membuat kelas." : undefined}
                action={
                  isOwner ? (
                    <Button onClick={() => setEditor({ kind: "jurusan", jurusan: null, kelas: null })}>
                      Tambah jurusan
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y divide-border">
                {jurusan.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">
                        {row.kode}
                        <span className="ml-1.5 font-normal text-text-2">{row.nama}</span>
                      </p>
                      <p className="text-[12px] text-text-2">{row.jumlah_kelas} kelas</p>
                    </div>
                    {isOwner ? (
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditor({ kind: "jurusan", jurusan: row, kelas: null })}
                        >
                          Ubah
                        </Button>
                        <Button
                          variant="dangerGhost"
                          size="sm"
                          onClick={() =>
                            setDeleteState({ kind: "jurusan", id: row.id, nama: row.nama })
                          }
                        >
                          Hapus
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
          ) : null}

          <Card className="overflow-hidden">
            <CardHeader
              title="Kelas"
              description={`${kelas.length} kelas`}
              actions={
                isOwner ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: null })}
                  >
                    <Icon name="plus" size={14} />
                    Tambah kelas
                  </Button>
                ) : undefined
              }
            />
            {kelas.length === 0 ? (
              <EmptyState
                icon="students"
                title="Belum ada kelas"
                description={isOwner ? "Kelas dipakai untuk menugaskan ujian." : undefined}
                action={
                  isOwner ? (
                    <Button onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: null })}>
                      Tambah kelas
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <DataTable
                rows={kelas}
                columns={columns}
                rowKey={(row) => row.id}
                card={(row) => (
                  <div className="px-4 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-medium">{row.nama}</p>
                        <p className="text-[12px] text-text-2">
                          {row.jurusan_kode} &middot; {row.jumlah_siswa} siswa
                        </p>
                      </div>
                      <Badge tone="neutral">Tingkat {row.tingkat}</Badge>
                    </div>
                    {isOwner ? (
                      <div className="mt-2 flex gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: row })}
                        >
                          Ubah
                        </Button>
                        <Button
                          variant="dangerGhost"
                          size="sm"
                          onClick={() =>
                            setDeleteState({ kind: "kelas", id: row.id, nama: row.nama })
                          }
                        >
                          Hapus
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )}
              />
            )}
          </Card>
        </div>
      )}

      {isOwner ? (
        <>
          <JurusanEditor
            open={editor?.kind === "jurusan"}
            target={editor?.jurusan ?? null}
            onClose={() => setEditor(null)}
            onSaved={(message) => {
              toast.push(message, "success");
              void load();
            }}
          />
          <KelasEditor
            open={editor?.kind === "kelas"}
            target={editor?.kelas ?? null}
            jurusan={jurusan}
            onClose={() => setEditor(null)}
            onSaved={(message) => {
              toast.push(message, "success");
              void load();
            }}
          />
          <ConfirmDialog
            open={deleteState !== null}
            title={deleteState?.kind === "jurusan" ? "Hapus jurusan?" : "Hapus kelas?"}
            description={`${deleteState?.nama ?? ""} akan dihapus. Pastikan tidak ada kelas atau siswa yang masih terhubung.`}
            confirmLabel="Hapus"
            tone="danger"
            loading={working}
            onConfirm={() => void confirmDelete()}
            onClose={() => setDeleteState(null)}
          />
        </>
      ) : null}
    </div>
  );
}
