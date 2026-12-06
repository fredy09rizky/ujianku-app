import { useCallback, useEffect, useState } from "react";
import type { DashboardData, UjianAdmin } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { useRouter } from "../lib/router";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  PageHeader,
  StatCard,
} from "../components/ui";
import { Icon, type IconName } from "../components/icons";
import { ExamPhaseBadge } from "../components/badges";

function ExamRow({
  exam,
  onMonitor,
  onTokens,
}: {
  exam: UjianAdmin;
  onMonitor: () => void;
  onTokens: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-border px-4 py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-[14px] font-medium">{exam.judul}</p>
          <ExamPhaseBadge fase={exam.fase} />
        </div>
        <p className="mt-1 truncate text-[12px] text-text-2">
          {exam.mapel} &middot; {exam.kelas_nama.join(", ") || "Tanpa kelas"} &middot;{" "}
          <span className="tabular">{formatDateTime(exam.window_start)}</span> &ndash;{" "}
          <span className="tabular">{formatDateTime(exam.window_end)}</span> WIB
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button variant="ghost" size="sm" onClick={onTokens}>
          Token
        </Button>
        <Button variant="secondary" size="sm" onClick={onMonitor}>
          Monitor
        </Button>
      </div>
    </div>
  );
}

const QUICK_STEPS: ReadonlyArray<{ label: string; to: string; icon: IconName }> = [
  { label: "Siapkan kelas & siswa", to: "/siswa", icon: "students" },
  { label: "Buat ujian & jadwal", to: "/ujian", icon: "exam" },
  { label: "Aktifkan ujian", to: "/ujian", icon: "check" },
  { label: "Awasi lewat monitor", to: "/monitor", icon: "monitor" },
];

export function DashboardPage() {
  const { navigate } = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<DashboardData>("/admin/dashboard"));
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Ringkasan ujian hari ini."
        actions={
          <>
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              <Icon name="refresh" size={16} />
              Muat ulang
            </Button>
            <Button onClick={() => navigate("/ujian")}>
              <Icon name="exam" size={16} />
              Kelola ujian
            </Button>
          </>
        }
      />

      {error ? <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} /> : null}

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="h-[104px] animate-pulse rounded-[12px] border border-border bg-surface"
            />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard
              label="Ujian hari ini"
              value={data.ujian_hari_ini}
              icon={<Icon name="exam" size={16} />}
              tone="primary"
            />
            <StatCard
              label="Ujian aktif"
              value={data.ujian_aktif}
              icon={<Icon name="check" size={16} />}
              tone="success"
            />
            <StatCard
              label="Siswa aktif"
              value={data.siswa_total}
              icon={<Icon name="students" size={16} />}
            />
            <StatCard
              label="Sesi berjalan"
              value={data.sesi_aktif}
              icon={<Icon name="monitor" size={16} />}
              tone="warning"
            />
            <StatCard
              label="Anomali 24 jam"
              value={data.anomali_24jam}
              hint={data.anomali_24jam > 0 ? "Periksa Monitor dan Aktivitas." : "Tidak ada anomali."}
              icon={<Icon name="alert" size={16} />}
              tone={data.anomali_24jam > 0 ? "danger" : "neutral"}
            />
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_320px]">
            <Card className="overflow-hidden">
              <CardHeader
                title="Ujian terbaru"
                description="Lima ujian terakhir."
                actions={
                  <Button variant="ghost" size="sm" onClick={() => navigate("/ujian")}>
                    Semua ujian
                    <Icon name="chevron-right" size={14} />
                  </Button>
                }
              />
              {data.ujian.length === 0 ? (
                <EmptyState
                  title="Belum ada ujian"
                  description="Buat ujian pertama, lalu aktifkan agar token dibuat otomatis."
                  icon="exam"
                  action={<Button onClick={() => navigate("/ujian")}>Buat ujian</Button>}
                />
              ) : (
                data.ujian.map((exam) => (
                  <ExamRow
                    key={exam.id}
                    exam={exam}
                    onMonitor={() => navigate(`/monitor?ujian_id=${exam.id}`)}
                    onTokens={() => navigate(`/ujian/${exam.id}/tokens`)}
                  />
                ))
              )}
            </Card>

            <div className="space-y-4">
              <Card className="p-4">
                <h2 className="text-[14px] font-semibold">Alur singkat</h2>
                <div className="mt-3 space-y-1.5">
                  {QUICK_STEPS.map((step) => (
                    <button
                      key={step.label}
                      type="button"
                      onClick={() => navigate(step.to)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[8px] border border-border px-3 py-2 text-left text-[13px] hover:border-border-strong hover:bg-surface"
                    >
                      <span className="flex items-center gap-2">
                        <span className="text-text-2">
                          <Icon name={step.icon} size={16} />
                        </span>
                        {step.label}
                      </span>
                      <Icon name="chevron-right" size={14} className="text-text-2" />
                    </button>
                  ))}
                </div>
              </Card>
              <Card className="p-4">
                <h2 className="text-[14px] font-semibold">Catatan</h2>
                <p className="mt-1.5 text-[12px] leading-5 text-text-2">
                  Token dibuat otomatis saat ujian diaktifkan. Batas waktu siswa selalu jam tutup
                  ujian.
                </p>
                <p className="mt-1.5 text-[12px] leading-5 text-text-2">
                  Angka dashboard dimuat saat halaman dibuka.
                </p>
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
