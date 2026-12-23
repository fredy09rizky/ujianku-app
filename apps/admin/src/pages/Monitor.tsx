import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BackupTokenData,
  ExtraTimeData,
  MonitorData,
  MonitorSiswaRow,
  UjianAdmin,
} from "@ujianku/shared";
import { EVENT_LABELS, deviceFlagLabel, isRedFlagEvent, MONITOR_POLL_SEC, SUSPECT_LABELS, EXAM_PHASE_LABELS } from "@ujianku/shared";
import { api, apiWithMeta, describeError } from "../lib/api";
import { useNowMs } from "../lib/clock";
import { cn, formatClock, formatDateTime } from "../lib/format";
import { useQueryParam, useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  ErrorBanner,
  Field,
  Modal,
  PageHeader,
  Select,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";
import { ExamPhaseBadge, SessionStatusBadge } from "../components/badges";

/** Upper bound for the client-side event dedupe set (newest ids are kept). */
const SEEN_EVENTS_LIMIT = 500;

function isActive(row: MonitorSiswaRow): boolean {
  return row.status === "BERJALAN" || row.status === "TERPUTUS" || row.status === "TERKUNCI";
}

/** A row has "Catatan" when there is anything worth explaining to the teacher. */
function hasNotes(row: MonitorSiswaRow): boolean {
  return (
    row.flags.length > 0 ||
    row.device_risk !== null ||
    row.suspect.length > 0 ||
    row.status === "TERKUNCI"
  );
}

export function MonitorPage() {
  const { navigate } = useRouter();
  const queryId = useQueryParam("ujian_id");
  const toast = useToast();
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [examsLoaded, setExamsLoaded] = useState(false);
  const [examsError, setExamsError] = useState<string | null>(null);
  const [data, setData] = useState<MonitorData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverTime, setServerTime] = useState<string | null>(null);
  const [backupTarget, setBackupTarget] = useState<MonitorSiswaRow | null>(null);
  const [backupResult, setBackupResult] = useState<BackupTokenData | null>(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [extraTarget, setExtraTarget] = useState<MonitorSiswaRow | null>(null);
  const [extraMinutes, setExtraMinutes] = useState("1");
  const [extraLoading, setExtraLoading] = useState(false);
  const [noteTargetId, setNoteTargetId] = useState<number | null>(null);
  const sinceRef = useRef<string | null>(null);
  const cursorRef = useRef<string | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  const seenEvents = useRef<Set<number>>(new Set());
  const pollingRef = useRef(false);
  const parsedQueryId = queryId ? Number(queryId) : null;
  const hasQuery = queryId !== null && queryId !== "";
  const queryIdValid =
    parsedQueryId !== null && Number.isInteger(parsedQueryId) && parsedQueryId > 0;
  // A link with an unknown/invalid `?ujian_id=` must say so instead of rendering
  // an empty monitor page that looks broken.
  const queryInvalid =
    hasQuery &&
    (!queryIdValid ||
      // Only claim "not found" when the exam list actually loaded; a failed load
      // is a server problem, not a wrong link (audit 13 Dec 2026).
      (examsLoaded && examsError === null && !exams.some((exam) => exam.id === parsedQueryId)));
  const fallbackId =
    exams.find((exam) => exam.fase === "BERLANGSUNG")?.id ??
    exams.find((exam) => exam.status === "AKTIF")?.id ??
    exams[0]?.id ??
    null;
  const selectedId = queryInvalid ? null : queryIdValid ? parsedQueryId : fallbackId;

  const loadExams = useCallback((): void => {
    setExamsError(null);
    api<UjianAdmin[]>("/admin/ujian")
      .then((rows) => {
        setExams(rows);
      })
      .catch((caught) => setExamsError(describeError(caught)))
      .finally(() => setExamsLoaded(true));
  }, []);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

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
        const redFlags = unseen.filter((event) => isRedFlagEvent(event.type));
        for (const event of redFlags.slice(0, 4)) {
          toast.push(
            `${event.siswa_nama ?? "Siswa"}: ${EVENT_LABELS[event.type] ?? event.type}`,
            "error",
          );
        }
        if (redFlags.length > 4) {
          // Never mark a batch "seen" silently: tell the teacher the rest exist.
          toast.push(
            `+${redFlags.length - 4} kejadian lain muncul. Buka detail siswa untuk melihat semuanya.`,
            "error",
          );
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
    // A teacher who switches tabs should see fresh data immediately on return,
    // not up to 15 seconds later.
    const onVisibility = (): void => {
      if (document.visibilityState === "visible") {
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [selectedId, poll]);

  const offset = useMemo(
    () => (serverTime ? Date.parse(serverTime) - Date.now() : 0),
    [serverTime],
  );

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
      toast.push(`Waktu tambahan ${extraMinutes} menit diberikan.`, "success");
      setExtraTarget(null);
      setData((current) =>
        current
          ? {
              ...current,
              siswa: current.siswa.map((row) =>
                row.sesi_id === result.sesi_id
                  ? { ...row, ends_at: result.ends_at, extra_time_sec: result.extra_time_sec }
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
  const maxExit = data?.batas.max_exit_forced ?? null;
  const maxBackup = data?.batas.max_backup_token_per_sesi ?? null;
  // Derive the detail target from the latest poll so the panel never shows stale
  // counters while the modal is open; it closes itself if the student disappears.
  const noteTarget =
    noteTargetId === null
      ? null
      : (data?.siswa.find((row) => row.siswa_id === noteTargetId) ?? null);

  const actionButtons = (row: MonitorSiswaRow) => {
    if (!row.sesi_id || !isActive(row)) {
      return <span className="text-[12px] text-text-2">-</span>;
    }
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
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
          {row.extra_time_sec > 0 ? "Sudah ditambah" : "Waktu tambahan"}
        </Button>
      </div>
    );
  };

  const notesCell = (row: MonitorSiswaRow) => {
    if (!hasNotes(row)) {
      return <span className="text-[12px] text-text-2">-</span>;
    }
    const risk = row.device_risk;
    return (
      <div className="flex min-w-0 flex-col items-start gap-1">
        <div className="flex flex-wrap items-center gap-1">
          {row.flags.slice(0, 2).map((flag) => (
            <Badge key={flag} tone="danger">
              {EVENT_LABELS[flag] ?? flag}
            </Badge>
          ))}
          {row.flags.length > 2 ? (
            <Badge tone="danger">+{row.flags.length - 2} kejadian</Badge>
          ) : null}
          {row.suspect.length > 0 ? <Badge tone="warning">Perlu dicek</Badge> : null}
        </div>
        {risk ? (
          <p className="text-[12px] leading-4 text-text-2">
            <span className="font-medium text-danger-text">Risiko perangkat {risk.skor}</span>
            {risk.flags[0] ? ` · ${deviceFlagLabel(risk.flags[0])}` : ""}
            {risk.flags.length > 1 ? ` +${risk.flags.length - 1} alasan` : ""}
          </p>
        ) : null}
        {/* The full list lives in a real panel instead of a native `title` tooltip:
            long tooltips cannot be read by keyboard/touch users and get clipped on
            desktop. The compact summary above stays the default view. */}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setNoteTargetId(row.siswa_id)}
          aria-haspopup="dialog"
          aria-label={`Lihat semua catatan ${row.nama_display}`}
        >
          <Icon name="info" size={14} />
          Lihat detail
        </Button>
      </div>
    );
  };

  const columns: ReadonlyArray<Column<MonitorSiswaRow>> = [
    {
      key: "siswa",
      header: "Siswa",
      cell: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{row.nama_display}</p>
          <p className="truncate font-mono text-[12px] text-text-2">@{row.username}</p>
        </div>
      ),
    },
    {
      key: "kelas",
      header: "Kelas",
      cell: (row) => <span className="text-[12px] text-text-2">{row.kelas_nama}</span>,
    },
    { key: "status", header: "Status", cell: (row) => <SessionStatusBadge status={row.status} /> },
    {
      key: "sisa",
      header: "Sisa",
      align: "right",
      cell: (row) => <LiveRemaining row={row} offset={offset} />,
    },
    {
      key: "keluar",
      header: "Keluar paksa",
      align: "right",
      cell: (row) => (
        <span
          className={cn(
            "tabular text-[13px]",
            maxExit !== null && row.exit_forced_count >= maxExit && "font-medium text-danger-text",
          )}
        >
          {row.exit_forced_count}
          <span className="text-text-2"> / {maxExit ?? "-"}</span>
        </span>
      ),
    },
    {
      key: "cadangan",
      header: "Token cadangan terpakai",
      align: "right",
      cell: (row) => (
        <span
          className={cn(
            "tabular text-[13px]",
            maxBackup !== null &&
              maxBackup > 0 &&
              row.backup_token_terpakai >= maxBackup &&
              "font-medium text-warning-text",
          )}
        >
          {row.backup_token_terpakai}
          <span className="text-text-2"> / {maxBackup ?? "-"}</span>
        </span>
      ),
    },
    {
      key: "catatan",
      header: "Catatan",
      className: "min-w-[168px]",
      cell: notesCell,
    },
    { key: "aksi", header: "Aksi", align: "right", cell: actionButtons },
  ];

  return (
    <div>
      <PageHeader
        title="Pemantauan"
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
              Ujian
            </label>
            <Select
              id="pilih-ujian-monitor"
              value={selectedId ? String(selectedId) : ""}
              onChange={(event) => navigate(`/monitor?ujian_id=${event.target.value}`)}
            >
              {exams.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {exam.judul} — {exam.kelas_nama.join(", ")} ({EXAM_PHASE_LABELS[exam.fase]})
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-2 text-[12px] text-text-2">
            <span
              className={cn("h-2 w-2 rounded-full", error ? "bg-danger" : "bg-success")}
              aria-hidden="true"
            />
            {error ? "Koneksi bermasalah" : lastSync ? `Diperbarui ${lastSync} WIB` : "Menunggu data"}
          </div>
        </Card>
      ) : null}

      {examsError ? (
        <ErrorBanner className="mb-4" message={examsError} onRetry={loadExams} />
      ) : null}

      {error ? <ErrorBanner className="mb-4" message={error} onRetry={() => void poll()} /> : null}

      {queryInvalid ? (
        <Card>
          <EmptyState
            icon="exam"
            title="Ujian tidak ditemukan"
            description="Ujian pada tautan ini tidak tersedia atau bukan bagian dari kelasmu."
            action={<Button onClick={() => navigate("/ujian")}>Ke daftar ujian</Button>}
          />
        </Card>
      ) : !selectedId ? (
        <Card>
          <EmptyState
            icon="monitor"
            title="Belum ada ujian untuk dipantau"
            description="Buat dan aktifkan ujian, lalu buka monitor dari daftar ujian."
            action={<Button onClick={() => navigate("/ujian")}>Kelola ujian</Button>}
          />
        </Card>
      ) : loading && !data ? (
        <Card className="p-4">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="h-12 animate-pulse rounded-[8px] bg-surface" />
            ))}
          </div>
        </Card>
      ) : data ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <ExamPhaseBadge fase={data.ujian.fase} />
            <Badge tone="neutral">{data.ujian.mapel}</Badge>
            <Badge tone="neutral">{data.ujian.kelas_nama.join(", ")}</Badge>
            <span className="tabular text-[12px] text-text-2">
              Sampai {formatDateTime(data.ujian.window_end)} WIB
            </span>
          </div>

          {summary ? (
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
              <SummaryChip label="Total" value={summary.total} />
              <SummaryChip label="Belum mulai" value={summary.belum_mulai} />
              <SummaryChip label="Berjalan" value={summary.berjalan} tone="success" />
              <SummaryChip label="Terputus" value={summary.terputus} tone="warning" />
              <SummaryChip label="Terkunci" value={summary.terkunci} tone="danger" />
              <SummaryChip label="Selesai" value={summary.selesai} tone="primary" />
              <SummaryChip label="Waktu habis" value={summary.waktu_habis} />
              <SummaryChip label="Dibatalkan" value={summary.dibatalkan} />
            </div>
          ) : null}

          {data.siswa.length === 0 ? (
            <Card>
              <EmptyState
                icon="students"
                title="Belum ada siswa"
                description="Pastikan kelas ujian ini punya siswa aktif, lalu muat ulang."
                action={<Button onClick={() => navigate("/siswa")}>Kelola siswa</Button>}
              />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <CardHeader
                title="Siswa"
                description={`${data.siswa.length} siswa · ${data.ringkasan.berjalan} berjalan`}
              />
              <DataTable
                caption="Status siswa dalam ujian"
                rows={data.siswa}
                columns={columns}
                rowKey={(row) => row.siswa_id}
                card={(row) => (
                  <div
                    className={cn(
                      "p-4",
                      hasNotes(row) && "border-l-2 border-l-danger-strong-border",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium">{row.nama_display}</p>
                        <p className="truncate text-[12px] text-text-2">
                          {row.kelas_nama} &middot; @{row.username}
                        </p>
                      </div>
                      <SessionStatusBadge status={row.status} />
                    </div>

                    <div className="my-3 grid grid-cols-3 gap-2 rounded-[8px] bg-surface px-3 py-2 text-center">
                      <div>
                        <p className="text-[12px] text-text-2">Sisa</p>
                        <LiveRemaining row={row} offset={offset} />
                      </div>
                      <div>
                        <p className="text-[12px] text-text-2">Keluar paksa</p>
                        <p
                          className={cn(
                            "tabular mt-1 text-[14px] font-semibold",
                            maxExit !== null &&
                              row.exit_forced_count >= maxExit &&
                              "text-danger-text",
                          )}
                        >
                          {row.exit_forced_count}
                          <span className="font-normal text-text-2"> / {maxExit ?? "-"}</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-text-2">Cadangan terpakai</p>
                        <p
                          className={cn(
                            "tabular mt-1 text-[14px] font-semibold",
                            maxBackup !== null &&
                              maxBackup > 0 &&
                              row.backup_token_terpakai >= maxBackup &&
                              "text-warning-text",
                          )}
                        >
                          {row.backup_token_terpakai}
                          <span className="font-normal text-text-2"> / {maxBackup ?? "-"}</span>
                        </p>
                      </div>
                    </div>

                    {row.flags.length > 0 ? (
                      <div className="mb-2 flex flex-wrap gap-1">
                        {row.flags.map((flag) => (
                          <Badge key={flag} tone="danger">
                            {EVENT_LABELS[flag] ?? flag}
                          </Badge>
                        ))}
                      </div>
                    ) : null}

                    {row.device_risk ? (
                      <div className="mb-2 rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2">
                        <p className="text-[12px] font-medium text-danger-text">
                          Pemeriksaan perangkat: skor {row.device_risk.skor}
                        </p>
                        <ul className="mt-1 space-y-0.5">
                          {row.device_risk.flags.map((flag) => (
                            <li key={flag} className="text-[12px] leading-5 text-danger-text">
                              &middot; {deviceFlagLabel(flag)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {row.suspect.length > 0 ? (
                      <div className="mb-2 rounded-[8px] border border-warning-border bg-warning-bg px-3 py-2">
                        <p className="text-[12px] font-medium text-warning-text">Perlu dicek</p>
                        <ul className="mt-1 space-y-0.5">
                          {row.suspect.map((reason) => (
                            <li key={reason} className="text-[12px] leading-5 text-warning-text">
                              &middot; {SUSPECT_LABELS[reason]}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <p className="text-[12px] text-text-2">
                      {row.last_beat_at
                        ? `Terakhir terhubung ${formatDateTime(row.last_beat_at)} WIB`
                        : "Belum pernah terhubung."}
                      {row.extra_time_sec > 0
                        ? ` · Waktu tambahan ${Math.round(row.extra_time_sec / 60)} menit`
                        : ""}
                    </p>

                    <div className="mt-3">{actionButtons(row)}</div>
                  </div>
                )}
              />
            </Card>
          )}
        </>
      ) : null}

      <Modal
        open={backupTarget !== null}
        title="Terbitkan token cadangan"
        description={
          backupTarget
            ? `Untuk ${backupTarget.nama_display}. Token hanya berlaku untuk sesi ujian ini.`
            : undefined
        }
        onClose={() => setBackupTarget(null)}
        dismissible={!backupLoading}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setBackupTarget(null)}
              disabled={backupLoading}
            >
              Batal
            </Button>
            <Button onClick={() => void issueBackupToken()} loading={backupLoading}>
              Terbitkan token
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-6 text-text-2">
          Dipakai saat siswa terkunci karena keluar paksa melewati batas.
          {maxBackup !== null ? ` Maksimal ${maxBackup} token cadangan per sesi.` : ""}
        </p>
      </Modal>

      <Modal
        open={backupResult !== null}
        title="Token cadangan"
        description="Tunjukkan ke siswa. Token tidak ditampilkan lagi setelah jendela ini ditutup."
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
            <p className="text-[12px] text-text-2">Token cadangan</p>
            <p className="mt-2 font-mono text-[28px] font-semibold tracking-[0.18em]">
              {backupResult.token}
            </p>
            <p className="tabular mt-2 text-[12px] text-text-2">
              {formatDateTime(backupResult.created_at)} WIB
            </p>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={extraTarget !== null}
        title="Berikan waktu tambahan"
        description={
          extraTarget
            ? `Untuk ${extraTarget.nama_display}. Maksimal sekali per sesi.`
            : undefined
        }
        onClose={() => setExtraTarget(null)}
        dismissible={!extraLoading}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setExtraTarget(null)}
              disabled={extraLoading}
            >
              Batal
            </Button>
            <Button onClick={() => void grantExtraTime()} loading={extraLoading}>
              Berikan tambahan
            </Button>
          </>
        }
      >
        <Field label="Waktu tambahan" htmlFor="extra-menit">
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
        <p className="mt-3 text-[12px] leading-5 text-text-2">
          Waktu tambahan menggeser batas akhir sesi siswa dan tercatat di berita acara.
        </p>
      </Modal>

      {/* Full "Catatan" per student. The desktop table keeps a compact summary so
          the row stays readable; this panel shows every red-flag event, every
          device-risk reason and every "perlu dicek" marker without truncation. */}
      <Modal
        open={noteTarget !== null}
        title="Catatan siswa"
        description={
          noteTarget
            ? `${noteTarget.nama_display} · ${noteTarget.kelas_nama} · @${noteTarget.username}`
            : undefined
        }
        onClose={() => setNoteTargetId(null)}
        size="sm"
        footer={<Button onClick={() => setNoteTargetId(null)}>Tutup</Button>}
      >
        {noteTarget ? (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <SessionStatusBadge status={noteTarget.status} />
              <span className="text-[12px] text-text-2">
                Keluar paksa {noteTarget.exit_forced_count} / {maxExit ?? "-"}
              </span>
              {noteTarget.suspect.length > 0 ? (
                <Badge tone="warning">{noteTarget.suspect.length} perlu dicek</Badge>
              ) : null}
            </div>

            {noteTarget.flags.length > 0 ? (
              <section>
                <h3 className="text-[12px] font-medium text-text-2">
                  Kejadian tercatat ({noteTarget.flags.length})
                </h3>
                <ul className="mt-2 space-y-1">
                  {noteTarget.flags.map((flag) => (
                    <li
                      key={flag}
                      data-note-flag={flag}
                      className="flex items-start gap-2 text-[13px] leading-5 text-danger-text"
                    >
                      <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
                      <span className="min-w-0 break-words">{EVENT_LABELS[flag] ?? flag}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {noteTarget.device_risk ? (
              <section>
                <h3 className="text-[12px] font-medium text-text-2">Risiko perangkat</h3>
                <p className="mt-1 text-[13px] leading-5">
                  Skor{" "}
                  <span className="tabular font-semibold text-danger-text">
                    {noteTarget.device_risk.skor}
                  </span>
                  {noteTarget.device_risk.flags.length > 0
                    ? ` · ${noteTarget.device_risk.flags.length} alasan`
                    : ""}
                </p>
                {noteTarget.device_risk.flags.length > 0 ? (
                  <ul className="mt-1 space-y-1">
                    {noteTarget.device_risk.flags.map((flag) => (
                      <li
                        key={flag}
                        data-note-risk-flag={flag}
                        className="flex items-start gap-2 text-[13px] leading-5 text-danger-text"
                      >
                        <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-danger" />
                        <span className="min-w-0 break-words">{deviceFlagLabel(flag)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}

            {noteTarget.suspect.length > 0 ? (
              <section>
                <h3 className="text-[12px] font-medium text-text-2">Perlu dicek</h3>
                <ul className="mt-2 space-y-1">
                  {noteTarget.suspect.map((reason) => (
                    <li
                      key={reason}
                      data-note-suspect={reason}
                      className="flex items-start gap-2 text-[13px] leading-5 text-warning-text"
                    >
                      <Icon name="info" size={14} className="mt-0.5 shrink-0" />
                      <span className="min-w-0 break-words">{SUSPECT_LABELS[reason]}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <p className="text-[12px] leading-5 text-text-2">
              Catatan ini dihitung server dari event ujian dan laporan pemeriksaan perangkat.
              Sinyal mentah perangkat tidak dikirim ke browser.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function LiveRemaining({ row, offset }: { row: MonitorSiswaRow; offset: number }) {
  // Only this tiny component subscribes to the one-second clock; the page and
  // every other card stay untouched between the 15-second polls.
  const now = useNowMs();
  if (!row.ends_at) {
    return <p className="tabular mt-1 text-[14px] font-semibold">-</p>;
  }
  const active = isActive(row);
  const remaining = active
    ? Math.max(0, Math.round((Date.parse(row.ends_at) - (now + offset)) / 1000))
    : 0;
  return (
    <p
      className={cn(
        "tabular mt-1 text-[14px] font-semibold",
        active && remaining > 0 && remaining < 60
          ? "text-danger-text"
          : active && remaining < 300
            ? "text-warning-text"
            : "text-text",
      )}
    >
      {remaining === 0 && !active ? "-" : formatClock(remaining)}
    </p>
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
      <p className="tabular text-[15px] font-semibold leading-none">{value}</p>
      <p className="mt-1 text-[12px] leading-4">{label}</p>
    </div>
  );
}
