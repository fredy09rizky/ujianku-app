import { useCallback, useEffect, useState } from "react";
import type { DashboardData, UjianAdmin } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { examStatusLabel, formatDateTime } from "../lib/format";
import { useRouter } from "../lib/router";
import { Badge, Button, Card, EmptyState, PageHeader, StatCard } from "../components/ui";
import { Icon } from "../components/icons";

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
          <p className="truncate text-sm font-medium">{exam.judul}</p>
          <Badge
            tone={
              exam.status === "AKTIF"
                ? "success"
                : exam.status === "SELESAI"
                  ? "primary"
                  : exam.status === "DIBATALKAN"
                    ? "danger"
                    : "neutral"
            }
          >
            {examStatusLabel(exam.status)}
          </Badge>
        </div>
        <p className="mt-0.5 truncate text-xs text-text-2">
          {exam.mapel} &middot; {exam.kelas_nama.join(", ") || "Tanpa kelas"} &middot;{" "}
          {formatDateTime(exam.window_start)} WIB
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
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
        description="Ringkasan ulangan hari ini dan yang sedang berjalan."
        actions={
          <>
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              <Icon name="refresh" size={16} />
              Muat ulang
            </Button>
            <Button onClick={() => navigate("/ujian")}>
              <Icon name="plus" size={16} />
              Kelola ujian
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

      {loading && !data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="h-[102px] animate-pulse rounded-[12px] border border-border bg-surface" />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard
              label="Ujian hari ini"
              value={data.ujian_hari_ini}
              icon={<Icon name="exam" size={18} />}
              tone="primary"
            />
            <StatCard
              label="Ujian aktif"
              value={data.ujian_aktif}
              icon={<Icon name="activity" size={18} />}
              tone="success"
            />
            <StatCard
              label="Siswa aktif"
              value={data.siswa_total}
              icon={<Icon name="students" size={18} />}
            />
            <StatCard
              label="Sesi berjalan"
              value={data.sesi_aktif}
              icon={<Icon name="monitor" size={18} />}
              tone="warning"
            />
            <StatCard
              label="Anomali 24 jam"
              value={data.anomali_24jam}
              hint={data.anomali_24jam > 0 ? "Periksa Monitor dan Aktivitas." : "Tidak ada anomali."}
              icon={<Icon name="alert" size={18} />}
              tone={data.anomali_24jam > 0 ? "danger" : "neutral"}
            />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_320px]">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold">Ujian terbaru</h2>
                  <p className="text-xs text-text-2">Lima ujian yang terakhir dibuat.</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate("/ujian")}>
                  Semua ujian
                  <Icon name="chevron-right" size={14} />
                </Button>
              </div>
              {data.ujian.length === 0 ? (
                <EmptyState
                  title="Belum ada ujian"
                  description="Buat ujian pertama untuk mulai membagikan token ke siswa."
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

            <Card className="p-4">
              <h2 className="text-sm font-semibold">Langkah cepat</h2>
              <p className="mt-0.5 text-xs text-text-2">Alur singkat menyiapkan ulangan.</p>
              <div className="mt-3 space-y-2">
                {[
                  { label: "1. Siapkan kelas & siswa", to: "/siswa", icon: "students" as const },
                  { label: "2. Buat ujian & aktifkan", to: "/ujian", icon: "exam" as const },
                  { label: "3. Cetak kartu token", to: "/ujian", icon: "printer" as const },
                  { label: "4. Awasi lewat monitor", to: "/monitor", icon: "monitor" as const },
                ].map((step) => (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => navigate(step.to)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[8px] border border-border px-3 py-2.5 text-left text-[13px] hover:border-border-strong hover:bg-surface"
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-text-3">
                        <Icon name={step.icon} size={16} />
                      </span>
                      {step.label}
                    </span>
                    <Icon name="chevron-right" size={14} />
                  </button>
                ))}
              </div>
              <div className="mt-4 rounded-[8px] bg-primary-subtle px-3 py-2.5 text-[11px] leading-5 text-primary">
                Monitor memakai satu permintaan agregat tiap 15 detik, hemat kuota.
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
