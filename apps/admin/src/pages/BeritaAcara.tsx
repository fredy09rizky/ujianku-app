import { useEffect, useState } from "react";
import type { UjianAdmin } from "@ujianku/shared";
import { api, describeError, openHtmlDocument } from "../lib/api";
import { formatDateTime, examStatusLabel } from "../lib/format";
import { useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Select,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";

export function BeritaAcaraPage() {
  const { navigate } = useRouter();
  const toast = useToast();
  const [exams, setExams] = useState<UjianAdmin[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<UjianAdmin[]>("/admin/ujian")
      .then((rows) => {
        setExams(rows);
        if (rows.length > 0) {
          setSelected(String(rows[0]?.id ?? ""));
        }
      })
      .catch((caught) => setError(describeError(caught)))
      .finally(() => setLoading(false));
  }, []);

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

  const exam = exams.find((item) => String(item.id) === selected);

  return (
    <div>
      <PageHeader
        title="Berita Acara"
        description="Dokumen formal per ujian untuk arsip sekolah. Format A4 siap cetak."
        actions={
          <Button variant="secondary" onClick={() => navigate("/ujian")}>
            <Icon name="exam" size={16} />
            Kelola ujian
          </Button>
        }
      />

      {error ? (
        <Card className="mb-4 flex items-center justify-between gap-3 border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-text">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
            Coba lagi
          </Button>
        </Card>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16 text-text-2">
          <Spinner size={24} />
        </div>
      ) : exams.length === 0 ? (
        <Card>
          <EmptyState
            icon="document"
            title="Belum ada ujian"
            description="Berita acara dibuat otomatis dari data ujian siswa. Buat ujian terlebih dahulu."
            action={<Button onClick={() => navigate("/ujian")}>Buat ujian</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <Card className="p-4">
            <h2 className="text-sm font-semibold">Pilih ujian</h2>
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
                    {item.judul} — {item.kelas_nama.join(", ")} ({examStatusLabel(item.status)})
                  </option>
                ))}
              </Select>
            </div>

            {exam ? (
              <div className="mt-4 rounded-[10px] border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="primary">{exam.mapel}</Badge>
                  <Badge tone={exam.status === "AKTIF" ? "success" : "neutral"}>
                    {examStatusLabel(exam.status)}
                  </Badge>
                </div>
                <h3 className="mt-2 text-[16px] font-semibold">{exam.judul}</h3>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                  <div>
                    <dt className="text-text-3">Kelas</dt>
                    <dd>{exam.kelas_nama.join(", ") || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-text-3">Durasi</dt>
                    <dd>{exam.durasi_menit} menit</dd>
                  </div>
                  <div>
                    <dt className="text-text-3">Jadwal buka</dt>
                    <dd>{formatDateTime(exam.window_start)} WIB</dd>
                  </div>
                  <div>
                    <dt className="text-text-3">Jadwal tutup</dt>
                    <dd>{formatDateTime(exam.window_end)} WIB</dd>
                  </div>
                  <div>
                    <dt className="text-text-3">Ujian siswa</dt>
                    <dd>{exam.sesi_count}</dd>
                  </div>
                  <div>
                    <dt className="text-text-3">Token terpakai</dt>
                    <dd>
                      {exam.token_terpakai}/{exam.token_count}
                    </dd>
                  </div>
                </dl>
                <Button className="mt-4 w-full sm:w-auto" onClick={() => void openDocument()} loading={opening}>
                  <Icon name="printer" size={16} />
                  Buka &amp; cetak berita acara
                </Button>
              </div>
            ) : null}
          </Card>

          <Card className="p-4">
            <h2 className="text-sm font-semibold">Isi dokumen</h2>
            <ul className="mt-3 space-y-2 text-[12px] leading-5 text-text-2">
              {[
                "Identitas ujian, mapel, jadwal, dan guru.",
                "Tabel kehadiran per siswa: mulai, selesai, durasi, mode selesai.",
                "Catatan keluar paksa, offline, dan flag anomali.",
                "Daftar anomali kronologis.",
                "Token cadangan yang diterbitkan.",
                "Kolom tanda tangan guru dan kepala program.",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-0.5 text-success">
                    <Icon name="check" size={14} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-border pt-3 text-[11px] leading-5 text-text-3">
              Dokumen dibuka di tab baru. Klik tombol &ldquo;Cetak&rdquo; di bagian atas tab tersebut,
              lalu pilih &ldquo;Simpan sebagai PDF&rdquo; untuk arsip. Nomor halaman dan footer dibuat
              otomatis.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
