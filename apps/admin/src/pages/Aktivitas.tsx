import { useCallback, useEffect, useRef, useState } from "react";
import type { EventRow, SiswaRow, UjianAdmin } from "@ujianku/shared";
import { deviceFlagLabel, EVENT_LABELS, EVENT_TYPES, isRedFlagEvent } from "@ujianku/shared";
import { api, describeError, downloadFile } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Select,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";

const PAGE_SIZE = 100;

function eventTone(type: string): "danger" | "neutral" {
  // One shared red-flag list keeps every page consistent with the monitor.
  return isRedFlagEvent(type) ? "danger" : "neutral";
}

/** Device-check events store `{skor, flags}`; show it in Indonesian, not raw JSON. */
const DEVICE_DETAIL_TYPES = new Set([
  "PERANGKAT_MENCURIGAKAN",
  "EMULATOR_BLOKIR",
  "ROOT_BLOKIR",
]);

function formatEventDetail(row: EventRow): string {
  if (row.detail === null) {
    return "-";
  }
  if (!DEVICE_DETAIL_TYPES.has(row.type)) {
    return row.detail;
  }
  try {
    const parsed: unknown = JSON.parse(row.detail);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const skor = record.skor;
      const flags = record.flags;
      if (typeof skor === "number" && Array.isArray(flags)) {
        const labels = flags
          .filter((flag): flag is string => typeof flag === "string")
          .map(deviceFlagLabel);
        return `Skor ${Math.round(skor)}${labels.length > 0 ? `: ${labels.join(", ")}` : ""}`;
      }
    }
  } catch {
    // Legacy/free-form detail: show it verbatim instead of failing the page.
  }
  return row.detail;
}

export function AktivitasPage() {
  const toast = useToast();
  const { navigate } = useRouter();
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [students, setStudents] = useState<SiswaRow[]>([]);
  const [selectedExam, setSelectedExam] = useState<string>("");
  const [selectedStudent, setSelectedStudent] = useState<string>("");
  const [selectedType, setSelectedType] = useState<string>("");
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const requestSeq = useRef(0);

  /** Loads the filter metadata (exams + students). Retryable on its own. */
  const loadMeta = useCallback(async (): Promise<void> => {
    try {
      const [examRows, studentRows] = await Promise.all([
        api<UjianAdmin[]>("/admin/ujian"),
        api<SiswaRow[]>("/admin/siswa"),
      ]);
      setExams(examRows);
      setStudents(studentRows);
      setSelectedExam((current) => current || String(examRows[0]?.id ?? ""));
    } catch (caught) {
      setError(describeError(caught));
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const load = useCallback(async () => {
    if (!selectedExam) {
      setEvents([]);
      return;
    }
    setLoading(true);
    setError(null);
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    try {
      const params = new URLSearchParams({
        ujian_id: selectedExam,
        limit: String(PAGE_SIZE),
        order: "desc",
      });
      if (selectedStudent) {
        params.set("siswa_id", selectedStudent);
      }
      if (selectedType) {
        params.set("type", selectedType);
      }
      const rows = await api<EventRow[]>(`/admin/events?${params.toString()}`);
      // A filter changed while an older request was in flight: that response is
      // stale and must not replace the newer filter's result.
      if (requestSeq.current !== seq) {
        return;
      }
      setEvents(rows);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (caught) {
      if (requestSeq.current === seq) {
        setError(describeError(caught));
      }
    } finally {
      if (requestSeq.current === seq) {
        setLoading(false);
      }
    }
  }, [selectedExam, selectedStudent, selectedType]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (!selectedExam || loadingMore || events.length === 0) {
      return;
    }
    const last = events[events.length - 1];
    if (!last) {
      return;
    }
    const seq = requestSeq.current;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        ujian_id: selectedExam,
        limit: String(PAGE_SIZE),
        order: "desc",
        before: `${last.ts}|${last.id}`,
      });
      if (selectedStudent) {
        params.set("siswa_id", selectedStudent);
      }
      if (selectedType) {
        params.set("type", selectedType);
      }
      const rows = await api<EventRow[]>(`/admin/events?${params.toString()}`);
      if (requestSeq.current !== seq) {
        return;
      }
      setEvents((current) => {
        const seen = new Set(current.map((event) => event.id));
        return [...current, ...rows.filter((event) => !seen.has(event.id))];
      });
      setHasMore(rows.length === PAGE_SIZE);
    } catch (caught) {
      if (requestSeq.current === seq) {
        toast.push(describeError(caught), "error");
      }
    } finally {
      setLoadingMore(false);
    }
  }, [selectedExam, selectedStudent, selectedType, loadingMore, events, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const download = async (): Promise<void> => {
    if (!selectedExam) {
      return;
    }
    setDownloading(true);
    try {
      // The CSV must match the filters the teacher sees on screen.
      const params = new URLSearchParams({ ujian_id: selectedExam });
      if (selectedStudent) {
        params.set("siswa_id", selectedStudent);
      }
      if (selectedType) {
        params.set("type", selectedType);
      }
      await downloadFile(
        `/admin/export/aktivitas?${params.toString()}`,
        `aktivitas-ujian-${selectedExam}${
          selectedStudent ? `-siswa-${selectedStudent}` : ""
        }${selectedType ? `-${selectedType}` : ""}.csv`,
      );
      toast.push("CSV aktivitas diunduh.", "success");
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setDownloading(false);
    }
  };

  const exam = exams.find((item) => String(item.id) === selectedExam);
  // Only students targeted by the selected exam can have events in it.
  const visibleStudents = exam
    ? students.filter((student) => exam.kelas_ids.includes(student.kelas_id))
    : students;

  const retryAll = (): void => {
    // The metadata request may be the one that failed (e.g. the first load), so
    // retrying the event list alone cannot recover the screen.
    void loadMeta();
    void load();
  };

  const columns: ReadonlyArray<Column<EventRow>> = [
    {
      key: "waktu",
      header: "Waktu (WIB)",
      cell: (row) => (
        <span className="tabular whitespace-nowrap text-[12px] text-text-2">
          {formatDateTime(row.ts)}
        </span>
      ),
    },
    { key: "siswa", header: "Siswa", cell: (row) => row.siswa_nama ?? "-" },
    {
      key: "kelas",
      header: "Kelas",
      cell: (row) => <span className="text-[12px] text-text-2">{row.kelas_nama ?? "-"}</span>,
    },
    {
      key: "kejadian",
      header: "Kejadian",
      cell: (row) => <Badge tone={eventTone(row.type)}>{EVENT_LABELS[row.type]}</Badge>,
    },
    {
      key: "detail",
      header: "Detail",
      cell: (row) => (
        // Wrap instead of truncating + native `title`: the audit detail is the
        // evidence a teacher may need to read in full on a tablet/laptop.
        <span className="block max-w-[360px] whitespace-normal break-words text-[12px] text-text-2">
          {formatEventDetail(row)}
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Aktivitas"
        description="Jejak audit kejadian ujian. Tidak bisa diubah dari aplikasi."
        actions={
          <>
            <Button variant="secondary" onClick={() => void load()} disabled={!selectedExam || loading}>
              <Icon name="refresh" size={16} />
              Muat ulang
            </Button>
            <Button
              variant="secondary"
              onClick={() => void download()}
              loading={downloading}
              disabled={!selectedExam}
            >
              <Icon name="download" size={16} />
              Ekspor CSV
            </Button>
          </>
        }
      />

      <Card className="mb-4 grid gap-3 p-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="aktivitas-ujian">
            Ujian
          </label>
          <Select
            id="aktivitas-ujian"
            value={selectedExam}
            onChange={(event) => {
              setSelectedExam(event.target.value);
              setSelectedStudent("");
            }}
          >
            {exams.map((item) => (
              <option key={item.id} value={item.id}>
                {item.judul} — {item.kelas_nama.join(", ")}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="label" htmlFor="aktivitas-siswa">
            Siswa
          </label>
          <Select
            id="aktivitas-siswa"
            value={selectedStudent}
            onChange={(event) => setSelectedStudent(event.target.value)}
          >
            <option value="">Semua siswa</option>
            {visibleStudents.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nama_display} ({item.kelas_nama})
              </option>
            ))}
          </Select>
        </div>
        <div>
          <label className="label" htmlFor="aktivitas-tipe">
            Tipe kejadian
          </label>
          <Select
            id="aktivitas-tipe"
            value={selectedType}
            onChange={(event) => setSelectedType(event.target.value)}
          >
            <option value="">Semua tipe</option>
            {EVENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {EVENT_LABELS[type]}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {exam ? (
        <p className="mb-3 text-[12px] text-text-2">
          {events.length} kejadian terbaru &middot; <span className="font-medium text-text">{exam.judul}</span>
        </p>
      ) : null}

      {error ? <ErrorBanner className="mb-4" message={error} onRetry={retryAll} /> : null}

      {loading && events.length === 0 ? (
        <Card className="p-4">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <div key={index} className="h-10 animate-pulse rounded-[8px] bg-surface" />
            ))}
          </div>
        </Card>
      ) : events.length === 0 ? (
        <Card>
          <EmptyState
            icon="activity"
            title={exams.length === 0 ? "Belum ada ujian" : "Belum ada kejadian"}
            description={
              exams.length === 0
                ? "Aktivitas muncul setelah ujian dibuat dan dijalankan siswa."
                : "Belum ada aktivitas yang cocok dengan filter ini."
            }
            action={
              exams.length === 0 ? (
                <Button onClick={() => navigate("/ujian")}>Kelola ujian</Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="Kejadian" description={`${events.length} baris`} />
          <DataTable
            caption="Kejadian ujian"
            rows={events}
            columns={columns}
            rowKey={(row) => row.id}
            card={(row) => (
              <div className="px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{row.siswa_nama ?? "-"}</p>
                    <p className="text-[12px] text-text-2">{row.kelas_nama ?? "-"}</p>
                  </div>
                  <Badge tone={eventTone(row.type)}>{EVENT_LABELS[row.type]}</Badge>
                </div>
                <p className="tabular mt-2 text-[12px] text-text-2">
                  {formatDateTime(row.ts)} WIB
                </p>
                {row.detail ? (
                  // Same Indonesian formatter as the desktop table, so the phone
                  // view never shows the raw JSON of a device-risk event.
                  <p className="mt-1 break-words text-[12px] text-text-2">
                    {formatEventDetail(row)}
                  </p>
                ) : null}
              </div>
            )}
          />
        </Card>
      )}

      {hasMore ? (
        <div className="mt-3 flex justify-center">
          <Button variant="secondary" onClick={() => void loadMore()} loading={loadingMore}>
            Muat lebih banyak
          </Button>
        </div>
      ) : null}
    </div>
  );
}
