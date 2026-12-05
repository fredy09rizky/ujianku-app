import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BackupTokenData,
  ExtraTimeData,
  MonitorData,
  MonitorSiswaRow,
  UjianAdmin,
} from "@ujianku/shared";
import { EVENT_LABELS, isRedFlagEvent, MONITOR_POLL_SEC, SUSPECT_LABELS } from "@ujianku/shared";
import { api, apiWithMeta, describeError } from "../lib/api";
import { cn, examStatusLabel, formatClock, formatDateTime, sessionStatusLabel } from "../lib/format";
import { useQueryParam, useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  PageHeader,
  Select,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";

/** Upper bound for the client-side event dedupe set (newest ids are kept). */
const SEEN_EVENTS_LIMIT = 500;

function isActive(row: MonitorSiswaRow): boolean {
  return row.status === "BERJALAN" || row.status === "TERPUTUS" || row.status === "TERKUNCI";
}

function statusTone(status: MonitorSiswaRow["status"]): "success" | "warning" | "danger" | "primary" | "neutral" | "offline" {
  switch (status) {
    case "BERJALAN":
      return "success";
    case "TERPUTUS":
      return "warning";
    case "TERKUNCI":
      return "danger";
    case "SELESAI":
      return "primary";
    case "WAKTU_HABIS":
      return "offline";
    default:
      return "neutral";
  }
}

function isFlagged(row: MonitorSiswaRow): boolean {
  return row.flags.length > 0 || row.status === "TERKUNCI";
}

export function MonitorPage() {
  const { navigate } = useRouter();
  const queryId = useQueryParam("ujian_id");
  const toast = useToast();
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [data, setData] = useState<MonitorData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [backupTarget, setBackupTarget] = useState<MonitorSiswaRow | null>(null);
  const [backupResult, setBackupResult] = useState<BackupTokenData | null>(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [extraTarget, setExtraTarget] = useState<MonitorSiswaRow | null>(null);
  const [extraMinutes, setExtraMinutes] = useState("1");
  const [extraLoading, setExtraLoading] = useState(false);
  const sinceRef = useRef<string | null>(null);
  const cursorRef = useRef<string | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const seenEvents = useRef<Set<number>>(new Set());
  const pollingRef = useRef(false);
  const parsedQueryId = queryId ? Number(queryId) : null;
  const selectedId =
    parsedQueryId && Number.isInteger(parsedQueryId) && parsedQueryId > 0
      ? parsedQueryId
      : (exams.find((exam) => exam.status === "AKTIF")?.id ?? exams[0]?.id ?? null);

  useEffect(() => {
    api<UjianAdmin[]>("/admin/ujian")
      .then(setExams)
      .catch((caught) => setError(describeError(caught)));
  }, []);

  useEffect(() => {
    selectedIdRef.current = selectedId;
    sinceRef.current = null;
    cursorRef.current = null;
    seenEvents.current = new Set();
    setData(null);
    setServerTime(null);
    setError(null);
    if (!selectedId) {
      return;
    }
    setLoading(true);
    let cancelled = false;
    apiWithMeta<MonitorData>(`/admin/monitor?ujian_id=${selectedId}`)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setData(result.data);
        if (result.serverTime) {
          setServerTime(result.serverTime);
          sinceRef.current = result.serverTime;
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
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const poll = useCallback(async () => {
    if (!selectedId || pollingRef.current) {
      return;
    }
    pollingRef.current = true;
    const requestedId = selectedId;
    try {
      // The first poll has no opaque cursor yet: use `since` with the server time
      // of the initial load. Sending an ISO timestamp as `cursor` is rejected by
      // the server's cursor decoder and would replay old events as new toasts.
      const cursor = cursorRef.current;
      const since = sinceRef.current;
      const suffix = cursor
        ? `&cursor=${encodeURIComponent(cursor)}`
        : since
          ? `&since=${encodeURIComponent(since)}`
          : "";
      const result = await apiWithMeta<MonitorData>(
        `/admin/monitor?ujian_id=${requestedId}${suffix}`,
      );
      // The teacher may have switched exams while this request was in flight;
      // the old response must not overwrite the new roster.
      if (selectedIdRef.current !== requestedId) {
        return;
      }
      setData(result.data);
      setError(null);
      if (result.serverTime) {
        setServerTime(result.serverTime);
      }
      // Keyset cursor from the server: guaranteed not to skip events that share
      // the same millisecond timestamp. It becomes the next poll's position.
      const nextCursor = result.data.next_cursor;
      if (nextCursor) {
        cursorRef.current = nextCursor;
      }
      const newEvents = result.data.events;
      if (newEvents.length > 0) {
        const unseen = newEvents.filter((event) => !seenEvents.current.has(event.id));
        for (const event of unseen.slice(0, 4)) {
          if (isRedFlagEvent(event.type)) {
            toast.push(
              `${event.siswa_nama ?? "Siswa"}: ${EVENT_LABELS[event.type]}`,
              "error",
            );
          }
        }
        for (const event of unseen) {
          seenEvents.current.add(event.id);
        }
        // Keep the dedupe set bounded for long monitor sessions. Set iteration
        // order is insertion order, so the tail holds the newest ids.
        if (seenEvents.current.size > SEEN_EVENTS_LIMIT) {
          seenEvents.current = new Set(Array.from(seenEvents.current).slice(-SEEN_EVENTS_LIMIT));
        }
      }
    } catch (caught) {
      if (selectedIdRef.current === requestedId) {
        setError(describeError(caught));
      }
    } finally {
      pollingRef.current = false;
    }
  }, [selectedId, toast]);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void poll();
      }
    }, MONITOR_POLL_SEC * 1000);
    return () => window.clearInterval(timer);
  }, [selectedId, poll]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const offset = useMemo(
    () => (serverTime ? Date.parse(serverTime) - Date.now() : 0),
    [serverTime],
  );

  const liveRemaining = (row: MonitorSiswaRow): number | null => {
    if (!row.ends_at) {
      return null;
    }
    if (!isActive(row)) {
      return 0;
    }
    const remaining = Math.round((Date.parse(row.ends_at) - (nowTick + offset)) / 1000);
    return Math.max(0, remaining);
  };

  const issueBackupToken = async (): Promise<void> => {
    if (!backupTarget) {
      return;
    }
    setBackupLoading(true);
    try {
      const result = await api<BackupTokenData>("/admin/backup-token", {
        method: "POST",
        body: { sesi_id: backupTarget.sesi_id },
      });
      setBackupResult(result);
      setBackupTarget(null);
      await poll();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setBackupLoading(false);
    }
  };

  const grantExtraTime = async (): Promise<void> => {
    if (!extraTarget) {
      return;
    }
    setExtraLoading(true);
    try {
      const result = await api<ExtraTimeData>("/admin/extra-time", {
        method: "POST",
        body: { sesi_id: extraTarget.sesi_id, menit: Number(extraMinutes) },
      });
      toast.push(`Tambahan ${extraMinutes} menit diberikan.`, "success");
      setExtraTarget(null);
      setData((current) =>
        current
          ? {
              ...current,
              siswa: current.siswa.map((row) =>
                row.sesi_id === result.sesi_id
                  ? {
                      ...row,
                      ends_at: result.ends_at,
                      extra_time_sec: result.extra_time_sec,
                    }
                  : row,
              ),
            }
          : current,
      );
      await poll();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setExtraLoading(false);
    }
  };

  const copyToken = async (): Promise<void> => {
    if (!backupResult) {
      return;
    }
    try {
      await navigator.clipboard.writeText(backupResult.token);
      toast.push("Token cadangan disalin.", "success");
    } catch {
      toast.push("Tidak bisa menyalin otomatis. Salin manual.", "error");
    }
  };

  const summary = data?.ringkasan;
  const lastSync = serverTime ? formatDateTime(serverTime) : null;

  return (
    <div>
      <PageHeader
        title="Monitor waktu nyata"
        description={`Diperbarui otomatis tiap ${MONITOR_POLL_SEC} detik mengikuti jam server.`}
        actions={
          <Button variant="secondary" onClick={() => void poll()} disabled={!selectedId}>
            <Icon name="refresh" size={16} />
            Perbarui
          </Button>
        }
      />

      {exams.length > 0 ? (
        <Card className="mb-4 grid gap-3 p-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <label className="label" htmlFor="pilih-ujian-monitor">
              Ujian yang dipantau
            </label>
            <Select
              id="pilih-ujian-monitor"
              value={selectedId ? String(selectedId) : ""}
              onChange={(event) => navigate(`/monitor?ujian_id=${event.target.value}`)}
            >
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.judul} — {exam.kelas_nama.join(", ")} ({examStatusLabel(exam.status)})
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-2 text-xs text-text-2">
            <span className={cn("h-2 w-2 rounded-full", error ? "bg-danger" : "bg-success")} />
            {error ? "Koneksi bermasalah" : lastSync ? `Diperbarui ${lastSync} WIB` : "Menunggu data"}
          </div>
        </Card>
      ) : null}

      {error ? (
        <ErrorBanner className="mb-4" message={error} onRetry={() => void poll()} />
      ) : null}

      {!selectedId ? (
        <Card>
          <EmptyState
            icon="monitor"
            title="Belum ada ujian untuk dipantau"
            description="Buat dan aktifkan ujian terlebih dahulu, lalu buka monitor dari daftar ujian."
            action={<Button onClick={() => navigate("/ujian")}>Kelola ujian</Button>}
          />
        </Card>
      ) : loading && !data ? (
        <div className="flex justify-center py-16 text-text-2">
          <Spinner size={24} />
        </div>
      ) : data ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Badge tone="primary">{data.ujian.judul}</Badge>
            <Badge tone="neutral">{data.ujian.mapel}</Badge>
            <Badge tone="neutral">{data.ujian.kelas_nama.join(", ")}</Badge>
            <span className="text-xs text-text-2">
              {data.ujian.durasi_menit} menit &middot; sampai {formatDateTime(data.ujian.window_end)} WIB
            </span>
          </div>

          {summary ? (
            <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-7">
              <SummaryChip label="Total" value={summary.total} />
              <SummaryChip label="Belum mulai" value={summary.belum_mulai} tone="neutral" />
              <SummaryChip label="Berjalan" value={summary.berjalan} tone="success" />
              <SummaryChip label="Terputus" value={summary.terputus} tone="warning" />
              <SummaryChip label="Terkunci" value={summary.terkunci} tone="danger" />
              <SummaryChip
                label="Selesai / waktu habis"
                value={summary.selesai + summary.waktu_habis}
                tone="primary"
              />
              <SummaryChip label="Dibatalkan" value={summary.dibatalkan} tone="neutral" />
            </div>
          ) : null}

          {data.siswa.length === 0 ? (
            <Card>
              <EmptyState
                icon="students"
                title="Belum ada siswa di kelas ujian ini"
                description="Pastikan kelas yang ditugaskan punya siswa aktif, lalu muat ulang."
                action={<Button onClick={() => navigate("/siswa")}>Kelola siswa</Button>}
              />
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {data.siswa.map((row) => {
                const remaining = liveRemaining(row);
                return (
                  <Card
                    key={row.siswa_id}
                    className={cn(
                      "p-4",
                      isFlagged(row) && "border-danger-strong-border shadow-[0_0_0_1px_rgba(220,38,38,0.12)]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-medium">{row.nama_display}</p>
                        <p className="truncate text-[12px] text-text-2">
                          {row.kelas_nama} &middot; @{row.username}
                        </p>
                      </div>
                      <Badge tone={statusTone(row.status)}>{sessionStatusLabel(row.status)}</Badge>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-[8px] bg-surface px-3 py-2 text-center">
                      <div>
                        <p className="text-[12px] uppercase tracking-[0.06em] text-text-2">Sisa</p>
                        <p
                          className={cn(
                            "mt-0.5 font-mono text-[15px] font-semibold",
                            remaining !== null && remaining > 0 && remaining < 60
                              ? "text-danger-text"
                              : remaining !== null && remaining < 300
                                ? "text-warning-text"
                                : "text-text",
                          )}
                        >
                          {remaining === null ? "-" : remaining === 0 && !isActive(row) ? "-" : formatClock(remaining)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] uppercase tracking-[0.06em] text-text-2">Keluar paksa</p>
                        <p className="mt-0.5 font-mono text-[15px] font-semibold">
                          {row.exit_forced_count}
                          <span className="text-text-2">
                            /{data?.batas.max_exit_forced ?? "-"}
                          </span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] uppercase tracking-[0.06em] text-text-2">Token</p>
                        <p className="mt-0.5 text-[12px] font-medium">
                          {row.token_status === "TERPAKAI" ? "Terpakai" : "Belum dipakai"}
                        </p>
                      </div>
                    </div>

                    {row.flags.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {row.flags.map((flag) => (
                          <Badge key={flag} tone="danger">
                            {EVENT_LABELS[flag]}
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    {row.suspect.length > 0 ? (
                      <div className="mt-2 rounded-[8px] border border-warning-border bg-warning-bg px-2 py-1.5">
                        <p className="text-[12px] font-medium text-warning-text">
                          Perlu dicek (bukan pelanggaran):
                        </p>
                        <ul className="mt-0.5 space-y-0.5">
                          {row.suspect.map((reason) => (
                            <li key={reason} className="text-[12px] text-warning-text">
                              &middot; {SUSPECT_LABELS[reason]}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <p className="mt-2 text-[12px] text-text-2">
                      {row.last_beat_at
                        ? `Terakhir terhubung: ${formatDateTime(row.last_beat_at)} WIB`
                        : "Belum pernah terhubung."}
                      {row.extra_time_sec > 0
                        ? ` · Tambahan ${Math.round(row.extra_time_sec / 60)} menit`
                        : ""}
                    </p>

                    {row.sesi_id && isActive(row) ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setBackupResult(null);
                            setBackupTarget(row);
                          }}
                        >
                          <Icon name="lock" size={14} />
                          Token cadangan
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={row.extra_time_sec > 0}
                          onClick={() => {
                            setExtraMinutes("1");
                            setExtraTarget(row);
                          }}
                        >
                          <Icon name="clock" size={14} />
                          {row.extra_time_sec > 0 ? "Waktu ditambah" : "Waktu tambahan"}
                        </Button>
                      </div>
                    ) : null}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : null}

      <Modal
        open={backupTarget !== null}
        title="Terbitkan token cadangan"
        description={
          backupTarget
            ? `Untuk ${backupTarget.nama_display}. Token hanya bisa dipakai untuk ujian siswa ini.`
            : undefined
        }
        onClose={() => setBackupTarget(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setBackupTarget(null)} disabled={backupLoading}>
              Batal
            </Button>
            <Button onClick={() => void issueBackupToken()} loading={backupLoading}>
              Terbitkan token
            </Button>
          </>
        }
      >
        <p className="text-[15px] leading-6 text-text-2">
          Gunakan saat siswa terkunci setelah keluar paksa melewati batas, atau saat guru perlu
          melanjutkan ujian siswa.
          {data ? ` Maksimal ${data.batas.max_backup_token_per_sesi} token cadangan per ujian siswa.` : ""}
        </p>
      </Modal>

      <Modal
        open={backupResult !== null}
        title="Token cadangan diterbitkan"
        description="Tunjukkan token ini kepada siswa. Token tidak akan ditampilkan lagi setelah jendela ini ditutup."
        onClose={() => setBackupResult(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => void copyToken()}>
              <Icon name="copy" size={16} />
              Salin
            </Button>
            <Button onClick={() => setBackupResult(null)}>Selesai</Button>
          </>
        }
      >
        {backupResult ? (
          <div className="rounded-[12px] border border-border bg-surface px-4 py-5 text-center">
            <p className="text-[12px] uppercase tracking-[0.08em] text-text-2">Token cadangan</p>
            <p className="mt-2 font-mono text-[32px] font-semibold tracking-[0.2em]">
              {backupResult.token}
            </p>
            <p className="mt-2 text-xs text-text-2">
              {formatDateTime(backupResult.created_at)} WIB
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={extraTarget !== null}
        title="Beri waktu tambahan"
        description={extraTarget ? `Untuk ${extraTarget.nama_display}. Maksimal sekali per ujian siswa.` : undefined}
        onClose={() => setExtraTarget(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setExtraTarget(null)} disabled={extraLoading}>
              Batal
            </Button>
            <Button onClick={() => void grantExtraTime()} loading={extraLoading}>
              Berikan tambahan
            </Button>
          </>
        }
      >
        <Field label="Tambahan waktu" htmlFor="extra-menit">
          <Select
            id="extra-menit"
            value={extraMinutes}
            onChange={(event) => setExtraMinutes(event.target.value)}
            disabled={extraLoading}
          >
            <option value="1">+1 menit</option>
            <option value="2">+2 menit</option>
            <option value="3">+3 menit</option>
          </Select>
        </Field>
        <p className="mt-3 text-xs leading-5 text-text-2">
          Waktu tambahan menggeser batas akhir ujian siswa dan tercatat di berita acara.
        </p>
      </Modal>
    </div>
  );
}

function SummaryChip({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "success" | "warning" | "danger" | "primary";
}) {
  const tones: Record<string, string> = {
    neutral: "border-border bg-bg text-text",
    success: "border-success-border bg-success-bg text-success-text",
    warning: "border-warning-border bg-warning-bg text-warning-text",
    danger: "border-danger-border bg-danger-bg text-danger-text",
    primary: "border-primary-border bg-primary-subtle text-primary",
  };
  return (
    <div className={cn("rounded-[8px] border px-2 py-2 text-center", tones[tone])}>
      <p className="text-[17px] font-semibold leading-none">{value}</p>
      <p className="mt-1 text-[12px] uppercase tracking-[0.05em]">{label}</p>
    </div>
  );
}
