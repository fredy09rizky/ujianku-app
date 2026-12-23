import { useCallback, useEffect, useState } from "react";
import {
  canManageExam,
  EXAM_TOKEN_BATCH_MAX,
  examIsEditable,
  type GenerateTokenData,
  type KelasRow,
  type UjianAdmin,
} from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDateTime, formatWindowLength } from "../lib/format";
import { useQueryParam, useRouter } from "../lib/router";
import {
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorBanner,
  Modal,
  NoticeBanner,
  PageHeader,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";
import { ExamPhaseBadge } from "../components/badges";
import { UjianForm } from "./UjianForm";

interface ConfirmState {
  kind: "cancel" | "delete";
  exam: UjianAdmin;
}

function TokenUsage({ exam }: { exam: UjianAdmin }) {
  if (exam.token_count === 0) {
    return <span className="text-[12px] text-text-2">Belum dibuat</span>;
  }
  return (
    <span className="tabular text-[13px]">
      {exam.token_terpakai}
      <span className="text-text-2"> / {exam.token_count}</span>
    </span>
  );
}

export function UjianPage() {
  const { navigate } = useRouter();
  const { admin } = useAuth();
  const toast = useToast();
  const createParam = useQueryParam("buat");
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [kelas, setKelas] = useState<KelasRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UjianAdmin | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [activateTarget, setActivateTarget] = useState<UjianAdmin | null>(null);
  const [activated, setActivated] = useState<UjianAdmin | null>(null);
  const [working, setWorking] = useState(false);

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

  // "/ujian?buat=1" (dashboard empty state) opens the create modal, then drops
  // the query so a refresh does not reopen it.
  useEffect(() => {
    if (createParam !== "1") {
      return;
    }
    setEditing(null);
    setFormOpen(true);
    navigate("/ujian", { replace: true });
  }, [createParam, navigate]);

  const openCreate = (): void => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (exam: UjianAdmin): void => {
    setEditing(exam);
    setFormOpen(true);
  };

  const activateExam = async (): Promise<void> => {
    if (!activateTarget) {
      return;
    }
    setWorking(true);
    try {
      // Tokens are pre-generated while the exam is still DRAF, in small batches
      // that stay inside the free-tier CPU budget. If generation fails midway the
      // exam stays a draft instead of becoming active with missing tokens.
      let sisa = 1;
      let attempts = 0;
      while (sisa > 0 && attempts < 50) {
        const batch = await api<GenerateTokenData>(
          `/admin/ujian/${activateTarget.id}/tokens/generate`,
          { method: "POST", body: { count: EXAM_TOKEN_BATCH_MAX } },
        );
        sisa = batch.sisa;
        attempts += 1;
        if (batch.dibuat === 0) {
          break;
        }
      }
      if (sisa > 0) {
        toast.push(
          "Token belum lengkap dibuat. Ujian tetap draf; coba aktifkan lagi.",
          "error",
        );
        return;
      }
      const updated = await api<UjianAdmin>(`/admin/ujian/${activateTarget.id}`, {
        method: "PATCH",
        body: { status: "AKTIF" },
      });
      const fresh = await api<UjianAdmin>(`/admin/ujian/${updated.id}`);
      setActivateTarget(null);
      setActivated(fresh);
      toast.push(
        (updated.token_tersisa ?? 0) > 0
          ? "Ujian diaktifkan, tetapi sebagian token belum dibuat. Buka kartu token lalu tekan Buat token."
          : "Ujian diaktifkan. Token dibuat otomatis.",
        (updated.token_tersisa ?? 0) > 0 ? "info" : "success",
      );
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setWorking(false);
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
        toast.push("Ujian dibatalkan.", "success");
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

  // A revoked creator may still monitor/print scoped data, but write control
  // moves to the owner once any target class is no longer assigned.
  const canManage = (exam: UjianAdmin): boolean =>
    admin !== null && canManageExam(admin, exam);

  const actionsFor = (exam: UjianAdmin) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        variant="ghost"
        size="sm"
        disabled={working}
        onClick={() => navigate(`/ujian/${exam.id}/tokens`)}
      >
        Token
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={working}
        onClick={() => navigate(`/monitor?ujian_id=${exam.id}`)}
      >
        Monitor
      </Button>
      {canManage(exam) ? (
        <>
          {/* Owner decision 23 Dec 2026: only a DRAF exam may be edited. Once it
              is active the setup is frozen; a mistake is fixed with "Batalkan". */}
          {examIsEditable(exam.status) ? (
            <Button variant="secondary" size="sm" disabled={working} onClick={() => openEdit(exam)}>
              Ubah
            </Button>
          ) : null}
          {examIsEditable(exam.status) ? (
            <Button size="sm" disabled={working} onClick={() => setActivateTarget(exam)}>
              Aktifkan
            </Button>
          ) : null}
          {exam.status !== "SELESAI" && exam.status !== "DIBATALKAN" ? (
            <Button
              variant="dangerGhost"
              size="sm"
              disabled={working}
              onClick={() => setConfirm({ kind: "cancel", exam })}
            >
              Batalkan
            </Button>
          ) : null}
          {exam.sesi_count === 0 ? (
            <Button
              variant="dangerGhost"
              size="sm"
              disabled={working}
              onClick={() => setConfirm({ kind: "delete", exam })}
            >
              Hapus
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );

  const columns: ReadonlyArray<Column<UjianAdmin>> = [
    {
      key: "judul",
      header: "Ujian",
      cell: (exam) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{exam.judul}</p>
          <p className="truncate text-[12px] text-text-2">{exam.mapel}</p>
        </div>
      ),
    },
    {
      key: "kelas",
      header: "Kelas",
      cell: (exam) => (
        <span className="block max-w-[200px] truncate text-[12px] text-text-2">
          {exam.kelas_nama.join(", ") || "-"}
        </span>
      ),
    },
    {
      key: "jadwal",
      header: "Jadwal (WIB)",
      cell: (exam) => {
        const length = formatWindowLength(exam.window_start, exam.window_end);
        return (
          <div className="tabular whitespace-nowrap text-[12px] text-text-2">
            <p>{formatDateTime(exam.window_start)}</p>
            <p>
              {formatDateTime(exam.window_end)}
              {length ? <span className="text-text-2"> &middot; {length}</span> : null}
            </p>
          </div>
        );
      },
    },
    { key: "token", header: "Token", cell: (exam) => <TokenUsage exam={exam} /> },
    { key: "status", header: "Status", cell: (exam) => <ExamPhaseBadge fase={exam.fase} /> },
    { key: "aksi", header: "Aksi", align: "right", cell: actionsFor },
  ];

  return (
    <div>
      <PageHeader
        title="Kelola Ujian"
        description="Buat ujian, atur jadwal buka–tutup, lalu aktifkan agar token dibuat otomatis."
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

      {error ? <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} /> : null}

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
            description="Buat ujian, isi jadwal buka dan tutup, lalu aktifkan."
            action={<Button onClick={openCreate}>Buat ujian</Button>}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="Daftar ujian" description={`${exams.length} ujian`} />
          <DataTable
            caption="Daftar ujian"
            rows={exams}
            columns={columns}
            rowKey={(exam) => exam.id}
            card={(exam) => {
              const length = formatWindowLength(exam.window_start, exam.window_end);
              return (
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium">{exam.judul}</p>
                      <p className="truncate text-[12px] text-text-2">{exam.mapel}</p>
                    </div>
                    <ExamPhaseBadge fase={exam.fase} />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
                    <div className="col-span-2">
                      <dt className="text-text-2">Kelas</dt>
                      <dd>{exam.kelas_nama.join(", ") || "-"}</dd>
                    </div>
                    <div>
                      <dt className="text-text-2">Buka</dt>
                      <dd className="tabular">{formatDateTime(exam.window_start)}</dd>
                    </div>
                    <div>
                      <dt className="text-text-2">Tutup</dt>
                      <dd className="tabular">
                        {formatDateTime(exam.window_end)}
                        {length ? <span className="text-text-2"> ({length})</span> : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-2">Token terpakai</dt>
                      <dd>
                        <TokenUsage exam={exam} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-2">Sesi</dt>
                      <dd className="tabular">{exam.sesi_count}</dd>
                    </div>
                  </dl>
                  <div className="mt-3 border-t border-border pt-2">{actionsFor(exam)}</div>
                </div>
              );
            }}
          />
        </Card>
      )}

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
        open={activateTarget !== null}
        title="Aktifkan ujian?"
        description={`Ujian "${activateTarget?.judul ?? ""}" akan aktif. Token untuk semua siswa aktif di kelas ujian ini dibuat otomatis.`}
        confirmLabel="Aktifkan"
        loading={working}
        onConfirm={() => void activateExam()}
        onClose={() => setActivateTarget(null)}
      />

      <Modal
        open={activated !== null}
        title="Ujian aktif"
        description="Token dibuat otomatis untuk semua siswa aktif di kelas ujian ini."
        onClose={() => setActivated(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setActivated(null)}>
              Tutup
            </Button>
            <Button
              onClick={() => {
                if (activated) {
                  navigate(`/ujian/${activated.id}/tokens`);
                }
              }}
            >
              <Icon name="printer" size={16} />
              Buka kartu token
            </Button>
          </>
        }
      >
        {activated ? (
          <div className="space-y-3">
            <p className="text-[13px] font-medium">{activated.judul}</p>
            <p className="tabular text-[12px] text-text-2">
              {activated.token_count} token &middot; {activated.kelas_nama.join(", ")}
            </p>
            <NoticeBanner
              tone="success"
              message="Token dibuat otomatis. Cetak kartu token, lalu bagikan ke siswa."
            />
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === "delete" ? "Hapus ujian?" : "Batalkan ujian?"}
        description={
          confirm?.kind === "delete"
            ? `Ujian "${confirm.exam.judul}" beserta tokennya akan dihapus permanen.`
            : `Ujian "${confirm?.exam.judul ?? ""}" akan dibatalkan dan semua sesi berjalan dihentikan.`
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
