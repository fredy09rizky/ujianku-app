import { useCallback, useEffect, useRef, useState } from "react";
import type { EventRow, SiswaRow, UjianAdmin } from "@ujianku/shared";
import {
  EVENT_LABELS,
  EVENT_TYPES,
  formatEventRow,
  isRedFlagEvent,
  wibInputToIso,
} from "@ujianku/shared";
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
  Input,
  PageHeader,
  Select,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";

const PAGE_SIZE = 100;

function startOfWibDate(date: string): string {
  return wibInputToIso(`${date}T00:00`);
}

function endOfWibDate(date: string): string {
  return wibInputToIso(`${date}T23:59:59`);
}

function eventTone(type: string): "danger" | "neutral" {
  // One shared red-flag list keeps every page consistent with the monitor.
  return isRedFlagEvent(type) ? "danger" : "neutral";
}

export function AktivitasPage() {
  const toast = useToast();
  const { navigate } = useRouter();
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [students, setStudents] = useState<SiswaRow[]>([]);
  const [selectedExam, setSelectedExam] = useState<string>("");
  const [selectedStudent, setSelectedStudent] = useState<string>("");
  const [selectedType, setSelectedType] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const requestSeq = useRef(0);
  const filterKeyRef = useRef("");

  /** Loads the filter metadata (exams + students). Retryable on its own. */
  const loadMeta = useCallback(async (): Promise<void> => {
    try {
      const [examRows, studentRows] = await Promise.all([
        api<UjianAdmin[]>("/admin/ujian"),
        api<SiswaRow[]>("/admin/siswa"),
      ]);
      setExams(examRows);
      setStudents(studentRows);
    } catch (caught) {
      setError(describeError(caught));
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const load = useCallback(async () => {
    // A filter change must not keep rows from the previous filter on screen; if
    // the request then fails, the teacher would read evidence under a wrong
    // exam title. Same-filter refresh keeps the rows to avoid a needless flash.
    const filterKey = `${selectedExam}|${selectedStudent}|${selectedType}|${fromDate}|${toDate}`;
    if (filterKey !== filterKeyRef.current) {
      filterKeyRef.current = filterKey;
      setEvents([]);
      setHasMore(false);
    }
    const fromIso = fromDate ? startOfWibDate(fromDate) : null;
    const toIso = toDate ? endOfWibDate(toDate) : null;
    if (fromIso !== null && toIso !== null && fromIso > toIso) {
      // Invalidate any request still in flight for the previous filter.
      requestSeq.current += 1;
      setLoading(false);
      setHasMore(false);
      setError("Tanggal awal harus sebelum tanggal akhir.");
      return;
    }
    setLoading(true);
    setError(null);
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), order: "desc" });
      if (selectedExam) {
        params.set("ujian_id", selectedExam);
      }
      if (selectedStudent) {
        params.set("siswa_id", selectedStudent);
      }
      if (selectedType) {
        params.set("type", selectedType);
      }
      if (fromIso) {
        params.set("from", fromIso);
      }
      if (toIso) {
        params.set("until", toIso);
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
  }, [selectedExam, selectedStudent, selectedType, fromDate, toDate]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (loading || loadingMore || events.length === 0) {
      return;
    }
    const last = events[events.length - 1];
    if (!last) {
      return;
    }
    const seq = requestSeq.current;
    setLoadingMore(true);
    try {
      const fromIso = fromDate ? startOfWibDate(fromDate) : null;
      const toIso = toDate ? endOfWibDate(toDate) : null;
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        order: "desc",
        before: `${last.ts}|${last.id}`,
      });
      if (selectedExam) {
        params.set("ujian_id", selectedExam);
      }
      if (selectedStudent) {
        params.set("siswa_id", selectedStudent);
      }
      if (selectedType) {
        params.set("type", selectedType);
      }
      if (fromIso) {
        params.set("from", fromIso);
      }
      if (toIso) {
        params.set("until", toIso);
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
  }, [
    selectedExam,
    selectedStudent,
    selectedType,
    fromDate,
    toDate,
    loading,
    loadingMore,
    events,
    toast,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  const download = async (): Promise<void> => {
    setDownloading(true);
    try {
      // The CSV must match the filters the teacher sees on screen.
      const params = new URLSearchParams();
      if (selectedExam) {
        params.set("ujian_id", selectedExam);
      }
      if (selectedStudent) {
        params.set("siswa_id", selectedStudent);
      }
      if (selectedType) {
        params.set("type", selectedType);
      }
      if (fromDate) {
        params.set("from", startOfWibDate(fromDate));
      }
      if (toDate) {
        params.set("until", endOfWibDate(toDate));
      }
      await downloadFile(
        `/admin/export/aktivitas?${params.toString()}`,
        `aktivitas-${selectedExam ? `ujian-${selectedExam}` : "semua"}${
          selectedStudent ? `-siswa-${selectedStudent}` : ""
        }${selectedType ? `-${selectedType}` : ""}${fromDate ? `-dari-${fromDate}` : ""}${
          toDate ? `-sampai-${toDate}` : ""
        }.csv`,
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
      key: "ujian",
      header: "Ujian",
      cell: (row) => (
        <span className="text-[12px] text-text-2">{row.ujian_judul ?? "-"}</span>
      ),
    },
    {
      key: "kejadian",
      header: "Kejadian",
      cell: (row) => (
        <Badge tone={eventTone(row.type)}>{EVENT_LABELS[row.type] ?? row.type}</Badge>
      ),
    },
    {
      key: "detail",
      header: "Detail",
      cell: (row) => (
        // Wrap instead of truncating + native `title`: the audit detail is the
        // evidence a teacher may need to read in full on a tablet/laptop.
        <span className="block max-w-[360px] whitespace-normal break-words text-[12px] text-text-2">
          {formatEventRow(row)}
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
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              <Icon name="refresh" size={16} />
              Muat ulang
            </Button>
            <Button variant="secondary" onClick={() => void download()} loading={downloading}>
              <Icon name="download" size={16} />
              Ekspor CSV
            </Button>
          </>
        }
      />

      <Card className="mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-5">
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
            <option value="">Semua ujian</option>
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
        <div>
          <label className="label" htmlFor="aktivitas-dari">
            Dari tanggal
          </label>
          <Input
            id="aktivitas-dari"
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="aktivitas-sampai">
            Sampai tanggal
          </label>
          <Input
            id="aktivitas-sampai"
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
          />
        </div>
      </Card>

      <p className="mb-3 text-[12px] text-text-2">
        {events.length} kejadian terbaru &middot;{" "}
        <span className="font-medium text-text">{exam ? exam.judul : "Semua ujian"}</span>
      </p>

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
                    <p className="text-[12px] text-text-2">{row.ujian_judul ?? "-"}</p>
                  </div>
                  <Badge tone={eventTone(row.type)}>{EVENT_LABELS[row.type] ?? row.type}</Badge>
                </div>
                <p className="tabular mt-2 text-[12px] text-text-2">
                  {formatDateTime(row.ts)} WIB
                </p>
                {row.detail ? (
                  // Same Indonesian formatter as the desktop table, so the phone
                  // view never shows the raw JSON of a device-risk event.
                  <p className="mt-1 break-words text-[12px] text-text-2">
                    {formatEventRow(row)}
                  </p>
                ) : null}
              </div>
            )}
          />
        </Card>
      )}

      {hasMore ? (
        <div className="mt-3 flex justify-center">
          <Button
            variant="secondary"
            onClick={() => void loadMore()}
            loading={loadingMore}
            disabled={loading || loadingMore}
          >
            Muat lebih banyak
          </Button>
        </div>
      ) : null}
    </div>
  );
}
