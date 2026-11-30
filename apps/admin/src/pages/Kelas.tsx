import { useCallback, useEffect, useState } from "react";
import type { JurusanRow, KelasRow } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";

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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setKode(target?.kode ?? "");
      setNama(target?.nama ?? "");
      setError(null);
    }
  }, [open, target]);

  const submit = async (): Promise<void> => {
    if (kode.trim().length < 2 || nama.trim().length < 1) {
      setError("Kode minimal 2 karakter dan nama wajib diisi.");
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
      description="Jurusan dipakai untuk mengelompokkan kelas. SMA boleh memakai satu jurusan umum."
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
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? (
          <div className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-[13px] text-danger-text">
            {error}
          </div>
        ) : null}
        <Field label="Kode jurusan" htmlFor="jurusan-kode" hint="Contoh: RPL, TKJ, AKL, MIPA.">
          <Input
            id="jurusan-kode"
            value={kode}
            onChange={(event) => setKode(event.target.value)}
            maxLength={12}
            autoCapitalize="characters"
            disabled={saving}
          />
        </Field>
        <Field label="Nama jurusan" htmlFor="jurusan-nama">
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
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setNama(target?.nama ?? "");
      setTingkat(String(target?.tingkat ?? 10));
      setJurusanId(String(target?.jurusan_id ?? jurusan[0]?.id ?? ""));
      setError(null);
    }
  }, [open, target, jurusan]);

  const submit = async (): Promise<void> => {
    if (!nama.trim() || !jurusanId) {
      setError("Nama kelas dan jurusan wajib diisi.");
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
      description="Nama kelas ditampilkan di aplikasi siswa dan laporan."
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
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? (
          <div className="rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2 text-[13px] text-danger-text">
            {error}
          </div>
        ) : null}
        <Field label="Nama kelas" htmlFor="kelas-nama" hint="Contoh: XI RPL 1.">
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
          <Field label="Jurusan" htmlFor="kelas-jurusan">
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
  const toast = useToast();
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
      const [jurusanRows, kelasRows] = await Promise.all([
        api<JurusanRow[]>("/admin/jurusan"),
        api<KelasRow[]>("/admin/kelas"),
      ]);
      setJurusan(jurusanRows);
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
      toast.push(
        deleteState.kind === "jurusan" ? "Jurusan dihapus." : "Kelas dihapus.",
        "success",
      );
      setDeleteState(null);
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setWorking(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Kelas & Jurusan"
        description="Struktur kelas untuk SMA maupun SMK. Satu siswa hanya punya satu kelas."
        actions={
          <>
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              <Icon name="refresh" size={16} />
              Muat ulang
            </Button>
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
        }
      />

      {error ? (
        <Card className="mb-4 flex items-center justify-between gap-3 border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-text">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            Coba lagi
          </Button>
        </Card>
      ) : null}

      {loading && jurusan.length === 0 && kelas.length === 0 ? (
        <div className="flex justify-center py-16 text-text-2">
          <Spinner size={24} />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">Jurusan</h2>
                <p className="text-xs text-text-2">{jurusan.length} jurusan</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditor({ kind: "jurusan", jurusan: null, kelas: null })}
              >
                <Icon name="plus" size={14} />
                Tambah
              </Button>
            </div>
            {jurusan.length === 0 ? (
              <EmptyState
                icon="classes"
                title="Belum ada jurusan"
                description="Tambahkan jurusan sebelum membuat kelas."
                action={
                  <Button
                    onClick={() => setEditor({ kind: "jurusan", jurusan: null, kelas: null })}
                  >
                    Tambah jurusan
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-border">
                {jurusan.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {row.kode} <span className="font-normal text-text-2">&middot; {row.nama}</span>
                      </p>
                      <p className="text-[11px] text-text-3">{row.jumlah_kelas} kelas</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditor({ kind: "jurusan", jurusan: row, kelas: null })}
                      >
                        Ubah
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger hover:bg-danger-bg hover:text-danger"
                        onClick={() =>
                          setDeleteState({ kind: "jurusan", id: row.id, nama: row.nama })
                        }
                      >
                        Hapus
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">Kelas</h2>
                <p className="text-xs text-text-2">{kelas.length} kelas</p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: null })}
              >
                <Icon name="plus" size={14} />
                Tambah
              </Button>
            </div>
            {kelas.length === 0 ? (
              <EmptyState
                icon="students"
                title="Belum ada kelas"
                description="Kelas dipakai untuk menugaskan ujian dan membuat token."
                action={
                  <Button onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: null })}>
                    Tambah kelas
                  </Button>
                }
              />
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="table-head">
                      <tr>
                        <th className="px-4 py-2.5">Kelas</th>
                        <th className="px-4 py-2.5">Tingkat</th>
                        <th className="px-4 py-2.5">Jurusan</th>
                        <th className="px-4 py-2.5">Siswa</th>
                        <th className="px-4 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {kelas.map((row) => (
                        <tr key={row.id} className="table-row">
                          <td className="px-4 py-2.5 font-medium">{row.nama}</td>
                          <td className="px-4 py-2.5 text-text-2">{row.tingkat}</td>
                          <td className="px-4 py-2.5 text-text-2">
                            {row.jurusan_kode}
                            <span className="ml-1 text-text-3">{row.jurusan_nama}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone={row.jumlah_siswa > 0 ? "primary" : "neutral"}>
                              {row.jumlah_siswa}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setEditor({ kind: "kelas", jurusan: null, kelas: row })
                                }
                              >
                                Ubah
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-danger hover:bg-danger-bg hover:text-danger"
                                onClick={() =>
                                  setDeleteState({ kind: "kelas", id: row.id, nama: row.nama })
                                }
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
                <div className="divide-y divide-border md:hidden">
                  {kelas.map((row) => (
                    <div key={row.id} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{row.nama}</p>
                          <p className="text-xs text-text-2">
                            {row.jurusan_kode} &middot; {row.jumlah_siswa} siswa
                          </p>
                        </div>
                        <Badge tone="neutral">Tingkat {row.tingkat}</Badge>
                      </div>
                      <div className="mt-2 flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditor({ kind: "kelas", jurusan: null, kelas: row })}
                        >
                          Ubah
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger"
                          onClick={() =>
                            setDeleteState({ kind: "kelas", id: row.id, nama: row.nama })
                          }
                        >
                          Hapus
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        </div>
      )}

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
    </div>
  );
}
