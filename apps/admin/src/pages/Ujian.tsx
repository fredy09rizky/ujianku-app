import { useCallback, useEffect, useState } from "react";
import type { KelasRow, UjianAdmin } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { durationText, examStatusLabel, formatDateTime } from "../lib/format";
import { useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  PageHeader,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";
import { useIsDesktop } from "../lib/useMediaQuery";
import { UjianForm } from "./UjianForm";

interface ConfirmState {
  kind: "cancel" | "delete";
  exam: UjianAdmin;
}

function StatusBadge({ exam }: { exam: UjianAdmin }) {
  const tone =
    exam.status === "AKTIF"
      ? "success"
      : exam.status === "SELESAI"
        ? "primary"
        : exam.status === "DIBATALKAN"
          ? "danger"
          : "neutral";
  return <Badge tone={tone}>{examStatusLabel(exam.status)}</Badge>;
}

function TokenCount({ exam }: { exam: UjianAdmin }) {
  if (exam.token_count === 0) {
    return <span className="text-xs text-text-2">Belum dibuat</span>;
  }
  return (
    <span className="font-mono text-[12px]">
      {exam.token_terpakai}/{exam.token_count}
    </span>
  );
}

export function UjianPage() {
  const isDesktop = useIsDesktop();
  const { navigate } = useRouter();
  const toast = useToast();
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [kelas, setKelas] = useState<KelasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UjianAdmin | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [working, setWorking] = useState(false);
  const [workingId, setWorkingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [examRows, kelasRows] = await Promise.all([
        api<UjianAdmin[]>("/admin/ujian"),
        api<KelasRow[]>("/admin/kelas"),
      ]);
      setExams(examRows);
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

  const openCreate = (): void => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (exam: UjianAdmin): void => {
    setEditing(exam);
    setFormOpen(true);
  };

  const updateStatus = async (exam: UjianAdmin, status: "AKTIF"): Promise<void> => {
    setWorking(true);
    setWorkingId(exam.id);
    try {
      await api<UjianAdmin>(`/admin/ujian/${exam.id}`, { method: "PATCH", body: { status } });
      toast.push("Ujian diaktifkan.", "success");
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setWorking(false);
      setWorkingId(null);
    }
  };

  const confirmAction = async (): Promise<void> => {
    if (!confirm) {
      return;
    }
    setWorking(true);
    try {
      if (confirm.kind === "cancel") {
        await api<UjianAdmin>(`/admin/ujian/${confirm.exam.id}`, {
          method: "PATCH",
          body: { status: "DIBATALKAN" },
        });
        toast.push("Ujian dibatalkan. Ujian siswa yang berjalan ikut dihentikan.", "success");
      } else {
        await api(`/admin/ujian/${confirm.exam.id}`, { method: "DELETE" });
        toast.push("Ujian dihapus.", "success");
      }
      setConfirm(null);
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
        title="Kelola Ujian"
        description="Buat ujian, atur jadwal, dan siapkan token per siswa."
        actions={
          <>
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              <Icon name="refresh" size={16} />
              Muat ulang
            </Button>
            <Button onClick={openCreate}>
              <Icon name="plus" size={16} />
              Buat ujian
            </Button>
          </>
        }
      />

      {error ? (
        <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} />
      ) : null}

      {loading && exams.length === 0 ? (
        <Card className="p-4">
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-[8px] bg-surface" />
            ))}
          </div>
        </Card>
      ) : exams.length === 0 ? (
        <Card>
          <EmptyState
            icon="exam"
            title="Belum ada ujian"
            description="Buat ujian pertama, aktifkan, lalu buat token untuk semua siswa di kelas yang ditugaskan."
            action={<Button onClick={openCreate}>Buat ujian pertama</Button>}
          />
        </Card>
      ) : isDesktop ? (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[15px]">
                <thead className="table-head">
                  <tr>
                    <th className="px-4 py-2.5">Ujian</th>
                    <th className="px-4 py-2.5">Kelas</th>
                    <th className="px-4 py-2.5">Jadwal buka</th>
                    <th className="px-4 py-2.5">Durasi</th>
                    <th className="px-4 py-2.5">Token</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {exams.map((exam) => (
                    <tr key={exam.id} className="table-row align-top">
                      <td className="px-4 py-3">
                        <p className="font-medium">{exam.judul}</p>
                        <p className="text-xs text-text-2">{exam.mapel}</p>
                      </td>
                      <td className="max-w-[180px] px-4 py-3 text-xs text-text-2">
                        {exam.kelas_nama.join(", ") || "-"}
                      </td>
                      <td className="px-4 py-3 text-xs text-text-2">
                        <p>{formatDateTime(exam.window_start)} WIB</p>
                        <p className="text-text-2">sampai {formatDateTime(exam.window_end)} WIB</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-text-2">
                        {durationText(exam.durasi_menit)}
                      </td>
                      <td className="px-4 py-3">
                        <TokenCount exam={exam} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge exam={exam} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/ujian/${exam.id}/tokens`)}
                          >
                            Token
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/monitor?ujian_id=${exam.id}`)}
                          >
                            Monitor
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => openEdit(exam)}>
                            Ubah
                          </Button>
                          {exam.status === "DRAF" ? (
                            <Button
                              size="sm"
                              loading={working && workingId === exam.id}
                              onClick={() => void updateStatus(exam, "AKTIF")}
                            >
                              Aktifkan
                            </Button>
                          ) : null}
                          {exam.status !== "DIBATALKAN" && exam.status !== "SELESAI" ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-danger-text hover:bg-danger-bg hover:text-danger-text"
                              onClick={() => setConfirm({ kind: "cancel", exam })}
                            >
                              Batalkan
                            </Button>
                          ) : null}
                          {exam.sesi_count === 0 ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-danger-text hover:bg-danger-bg hover:text-danger-text"
                              onClick={() => setConfirm({ kind: "delete", exam })}
                            >
                              Hapus
                            </Button>
                          ) : null}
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
            {exams.map((exam) => (
              <Card key={exam.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium">{exam.judul}</p>
                    <p className="text-xs text-text-2">{exam.mapel}</p>
                  </div>
                  <StatusBadge exam={exam} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                  <div>
                    <dt className="text-text-2">Kelas</dt>
                    <dd>{exam.kelas_nama.join(", ") || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Durasi</dt>
                    <dd>{durationText(exam.durasi_menit)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Jadwal buka</dt>
                    <dd>{formatDateTime(exam.window_start)} WIB</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Token terpakai</dt>
                    <dd>
                      <TokenCount exam={exam} />
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(`/ujian/${exam.id}/tokens`)}
                  >
                    Token
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(`/monitor?ujian_id=${exam.id}`)}
                  >
                    Monitor
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => openEdit(exam)}>
                    Ubah
                  </Button>
                  {exam.status === "DRAF" ? (
                    <Button
                      size="sm"
                      loading={working && workingId === exam.id}
                      onClick={() => void updateStatus(exam, "AKTIF")}
                    >
                      Aktifkan
                    </Button>
                  ) : null}
                  {exam.status !== "DIBATALKAN" && exam.status !== "SELESAI" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger-text"
                      onClick={() => setConfirm({ kind: "cancel", exam })}
                    >
                      Batalkan
                    </Button>
                  ) : null}
                  {exam.sesi_count === 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger-text"
                      onClick={() => setConfirm({ kind: "delete", exam })}
                    >
                      Hapus
                    </Button>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        )
      }

      <UjianForm
        open={formOpen}
        exam={editing}
        kelas={kelas}
        onClose={() => setFormOpen(false)}
        onSaved={(message) => {
          toast.push(message, "success");
          void load();
        }}
      />

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === "delete" ? "Hapus ujian?" : "Batalkan ujian?"}
        description={
          confirm?.kind === "delete"
            ? `Ujian "${confirm.exam.judul}" beserta tokennya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.`
            : `Ujian "${confirm?.exam.judul ?? ""}" akan dibatalkan. Semua ujian siswa yang sedang berjalan ikut dihentikan dan tercatat di berita acara.`
        }
        confirmLabel={confirm?.kind === "delete" ? "Hapus" : "Batalkan ujian"}
        tone="danger"
        loading={working}
        onConfirm={() => void confirmAction()}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
