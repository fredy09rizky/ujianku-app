import { useCallback, useEffect, useState } from "react";
import type { UjianAdmin } from "@ujianku/shared";
import { api, describeError, downloadFile, openHtmlDocument } from "../lib/api";
import { formatDateTime, formatWindowLength } from "../lib/format";
import { useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Select,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";
import { ExamPhaseBadge } from "../components/badges";

const DOCUMENT_ITEMS = [
  "Identitas ujian, mapel, jadwal, dan guru.",
  "Kehadiran per siswa: mulai, selesai, mode selesai.",
  "Keluar paksa, offline, dan catatan anomali.",
  "Token cadangan yang diterbitkan.",
  "Kolom tanda tangan guru.",
];

export function BeritaAcaraPage() {
  const { navigate } = useRouter();
  const toast = useToast();
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const rows = await api<UjianAdmin[]>("/admin/ujian");
      setExams(rows);
      // Keep the current choice only while it still exists (an exam may have
      // been deleted while this page was open); otherwise fall back to the first.
      setSelected((current) =>
        rows.some((row) => String(row.id) === current) ? current : String(rows[0]?.id ?? ""),
      );
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openDocument = async (): Promise<void> => {
    if (!selected) {
      return;
    }
    setOpening(true);
    try {
      await openHtmlDocument(`/admin/ujian/${selected}/berita-acara`);
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setOpening(false);
    }
  };

  const downloadRecap = async (): Promise<void> => {
    if (!selected) {
      return;
    }
    setDownloading(true);
    try {
      await downloadFile(`/admin/export/rekap?ujian_id=${selected}`, `rekap-ujian-${selected}.csv`);
      toast.push("CSV rekap diunduh.", "success");
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setDownloading(false);
    }
  };

  const exam = exams.find((item) => String(item.id) === selected);
  const windowLength = exam ? formatWindowLength(exam.window_start, exam.window_end) : null;

  return (
    <div>
      <PageHeader
        title="Berita Acara"
        description="Dokumen arsip per ujian, format A4 siap cetak."
        actions={
          <Button variant="secondary" onClick={() => navigate("/ujian")}>
            <Icon name="exam" size={16} />
            Kelola ujian
          </Button>
        }
      />

      {error ? (
        <div className="mb-4 space-y-2">
          <ErrorBanner message={error} onRetry={() => void load()} />
          <Button variant="secondary" onClick={() => navigate("/ujian")}>
            Kembali ke daftar ujian
          </Button>
        </div>
      ) : null}

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-text-2">
          <Spinner size={24} />
          <Button variant="secondary" onClick={() => navigate("/ujian")}>
            Kembali
          </Button>
        </div>
      ) : exams.length === 0 && !error ? (
        <Card>
          <EmptyState
            icon="document"
            title="Belum ada ujian"
            description="Berita acara dibuat dari data sesi ujian."
            action={<Button onClick={() => navigate("/ujian")}>Buat ujian</Button>}
          />
        </Card>
      ) : exams.length === 0 ? null : (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <Card className="p-4">
            <h2 className="text-[14px] font-semibold">Pilih ujian</h2>
            <div className="mt-3">
              <label className="label" htmlFor="berita-ujian">
                Ujian
              </label>
              <Select
                id="berita-ujian"
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
              >
                {exams.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.judul} — {item.kelas_nama.join(", ")}
                  </option>
                ))}
              </Select>
            </div>

            {exam ? (
              <div className="mt-4 rounded-[12px] border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ExamPhaseBadge fase={exam.fase} />
                  <Badge tone="neutral">{exam.mapel}</Badge>
                </div>
                <h3 className="mt-2 text-[15px] font-semibold">{exam.judul}</h3>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
                  <div>
                    <dt className="text-text-2">Kelas</dt>
                    <dd>{exam.kelas_nama.join(", ") || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Durasi jadwal</dt>
                    <dd className="tabular">{windowLength ?? "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Jadwal buka</dt>
                    <dd className="tabular">{formatDateTime(exam.window_start)} WIB</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Jadwal tutup</dt>
                    <dd className="tabular">{formatDateTime(exam.window_end)} WIB</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Sesi siswa</dt>
                    <dd className="tabular">{exam.sesi_count}</dd>
                  </div>
                  <div>
                    <dt className="text-text-2">Token terpakai</dt>
                    <dd className="tabular">
                      {exam.token_terpakai}/{exam.token_count}
                    </dd>
                  </div>
                </dl>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Button onClick={() => void openDocument()} loading={opening}>
                    <Icon name="printer" size={16} />
                    Buka &amp; cetak
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void downloadRecap()}
                    loading={downloading}
                  >
                    <Icon name="download" size={16} />
                    Unduh rekap CSV
                  </Button>
                </div>
              </div>
            ) : null}
          </Card>

          <Card className="p-4">
            <h2 className="text-[14px] font-semibold">Isi dokumen</h2>
            <ul className="mt-3 space-y-2 text-[12px] leading-5 text-text-2">
              {DOCUMENT_ITEMS.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-1 shrink-0 text-text-2">
                    <Icon name="check" size={14} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-border pt-3 text-[12px] leading-5 text-text-2">
              Dokumen dibuka di tab baru. Klik &ldquo;Cetak&rdquo; lalu pilih &ldquo;Simpan sebagai
              PDF&rdquo; untuk arsip.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
