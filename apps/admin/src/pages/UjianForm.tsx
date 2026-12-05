import { useEffect, useMemo, useState } from "react";
import type { KelasRow, UjianAdmin, UjianStatus } from "@ujianku/shared";
import { isoToWibInput, wibInputToIso } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { focusFirstError, firstError, type FieldErrors } from "../lib/formErrors";
import { Button, ErrorBanner, Field, Input, Modal, Select } from "../components/ui";

interface FormState {
  judul: string;
  mapel: string;
  kelas_ids: number[];
  link_form: string;
  durasi_menit: string;
  window_start: string;
  window_end: string;
  status: UjianStatus;
}

function defaultWindow(): { start: string; end: string } {
  const start = new Date(Date.now() + 30 * 60 * 1000);
  const end = new Date(Date.now() + 150 * 60 * 1000);
  return { start: isoToWibInput(start.toISOString()), end: isoToWibInput(end.toISOString()) };
}

export function UjianForm({
  open,
  exam,
  kelas,
  onClose,
  onSaved,
}: {
  open: boolean;
  exam: UjianAdmin | null;
  kelas: KelasRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState<FormState>(() => {
    const fallback = defaultWindow();
    return {
      judul: "",
      mapel: "",
      kelas_ids: [],
      link_form: "",
      durasi_menit: "45",
      window_start: fallback.start,
      window_end: fallback.end,
      status: "DRAF",
    };
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const hasSessions = Boolean(exam && exam.sesi_count > 0);

  useEffect(() => {
    if (!open) {
      return;
    }
    setError(null);
    setFieldErrors({});
    if (exam) {
      setForm({
        judul: exam.judul,
        mapel: exam.mapel,
        kelas_ids: exam.kelas_ids,
        link_form: "",
        durasi_menit: String(exam.durasi_menit),
        window_start: isoToWibInput(exam.window_start),
        window_end: isoToWibInput(exam.window_end),
        status: exam.status,
      });
    } else {
      const fallback = defaultWindow();
      setForm({
        judul: "",
        mapel: "",
        kelas_ids: [],
        link_form: "",
        durasi_menit: "45",
        window_start: fallback.start,
        window_end: fallback.end,
        status: "DRAF",
      });
    }
  }, [open, exam]);

  const selectedKelas = useMemo(
    () => new Set(form.kelas_ids),
    [form.kelas_ids],
  );

  const toggleKelas = (id: number): void => {
    setForm((current) => ({
      ...current,
      kelas_ids: current.kelas_ids.includes(id)
        ? current.kelas_ids.filter((item) => item !== id)
        : [...current.kelas_ids, id],
    }));
  };

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    if (form.judul.trim().length < 3) {
      errors.judul = "Judul ujian minimal 3 karakter.";
    }
    if (form.mapel.trim().length < 2) {
      errors.mapel = "Mata pelajaran minimal 2 karakter.";
    }
    if (form.kelas_ids.length === 0) {
      errors.kelas_ids = "Pilih minimal satu kelas.";
    }
    const durasi = Number(form.durasi_menit);
    if (!Number.isInteger(durasi) || durasi < 1 || durasi > 180) {
      errors.durasi_menit = "Durasi harus bilangan bulat 1 sampai 180 menit.";
    }
    if (!exam && form.link_form.trim().length === 0) {
      errors.link_form = "Link form wajib diisi saat membuat ujian.";
    }
    try {
      const start = wibInputToIso(form.window_start);
      const end = wibInputToIso(form.window_end);
      if (Date.parse(end) <= Date.parse(start)) {
        errors.window_end = "Jadwal tutup harus setelah jadwal buka.";
      }
    } catch {
      errors.window_start = "Format jadwal WIB tidak valid.";
    }
    return errors;
  };

  const handleSubmit = async (): Promise<void> => {
    const errors = validate();
    setFieldErrors(errors);
    const clientError = firstError(errors);
    if (clientError) {
      setError(clientError);
      focusFirstError(errors, "ujian-");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const windowStart = wibInputToIso(form.window_start);
      const windowEnd = wibInputToIso(form.window_end);
      if (exam) {
        if (hasSessions) {
          await api<UjianAdmin>(`/admin/ujian/${exam.id}`, {
            method: "PATCH",
            body: { window_start: windowStart, window_end: windowEnd },
          });
        } else {
          const body: Record<string, unknown> = {
            judul: form.judul.trim(),
            mapel: form.mapel.trim(),
            kelas_ids: form.kelas_ids,
            durasi_menit: Number(form.durasi_menit),
            window_start: windowStart,
            window_end: windowEnd,
            status: form.status,
          };
          if (form.link_form.trim()) {
            body.link_form = form.link_form.trim();
          }
          await api<UjianAdmin>(`/admin/ujian/${exam.id}`, { method: "PATCH", body });
        }
        onSaved("Perubahan ujian disimpan.");
      } else {
        await api<UjianAdmin>("/admin/ujian", {
          method: "POST",
          body: {
            judul: form.judul.trim(),
            mapel: form.mapel.trim(),
            kelas_ids: form.kelas_ids,
            link_form: form.link_form.trim(),
            durasi_menit: Number(form.durasi_menit),
            window_start: windowStart,
            window_end: windowEnd,
          },
        });
        onSaved("Ujian dibuat. Aktifkan saat siap dibagikan.");
      }
      onClose();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={exam ? "Ubah ujian" : "Buat ujian baru"}
      description={
        hasSessions
          ? "Ujian ini sudah dipakai siswa. Setelah ujian berjalan, hanya jadwal yang bisa diubah."
          : "Link form akan dienkripsi di server dan tidak pernah ditampilkan kembali."
      }
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="ujian-form" loading={saving}>
            {exam ? "Simpan perubahan" : "Buat ujian"}
          </Button>
        </>
      }
    >
      <form
        id="ujian-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        {hasSessions ? (
          <div className="rounded-[8px] border border-warning-border bg-warning-bg px-3 py-2 text-[12px] leading-5 text-warning-text">
            Hanya jadwal buka/tutup yang bisa diubah. Untuk menghentikan ujian, gunakan tombol
            Batalkan pada daftar ujian.
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Judul ujian" htmlFor="ujian-judul" error={fieldErrors.judul}>
            <Input
              id="ujian-judul"
              value={form.judul}
              onChange={(event) => setForm((current) => ({ ...current, judul: event.target.value }))}
              disabled={saving || hasSessions}
              maxLength={160}
            />
          </Field>
          <Field label="Mata pelajaran" htmlFor="ujian-mapel" error={fieldErrors.mapel}>
            <Input
              id="ujian-mapel"
              value={form.mapel}
              onChange={(event) => setForm((current) => ({ ...current, mapel: event.target.value }))}
              disabled={saving || hasSessions}
              maxLength={80}
            />
          </Field>
        </div>

        <Field
          group
          label="Kelas yang ditugaskan"
          hint="Token hanya dibuat untuk siswa aktif di kelas-kelas ini."
          error={fieldErrors.kelas_ids}
        >
          {kelas.length === 0 ? (
            <p className="rounded-[8px] border border-border bg-surface px-3 py-2 text-[13px] text-text-2">
              Belum ada kelas. Tambahkan jurusan dan kelas di menu Kelas &amp; Jurusan.
            </p>
          ) : (
            <div className="scroll-thin grid max-h-44 gap-1 overflow-y-auto rounded-[8px] border border-border p-2 sm:grid-cols-2">
              {kelas.map((item) => (
                <label
                  key={item.id}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] px-2 py-1.5 text-[13px] hover:bg-surface"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={selectedKelas.has(item.id)}
                    onChange={() => toggleKelas(item.id)}
                    disabled={saving || hasSessions}
                  />
                  <span className="min-w-0 truncate">
                    {item.nama}
                    <span className="ml-1 text-text-2">({item.jurusan_kode})</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </Field>

        <Field
          label={exam ? "Link form baru (opsional)" : "Link form"}
          hint={
            exam
              ? "Biarkan kosong untuk mempertahankan link lama. Isi hanya jika ingin menggantinya."
              : "Google Forms atau Microsoft Forms milik guru pengampu."
          }
          htmlFor="ujian-link"
          error={fieldErrors.link_form}
        >
          <Input
            id="ujian-link"
            type="url"
            inputMode="url"
            value={form.link_form}
            onChange={(event) =>
              setForm((current) => ({ ...current, link_form: event.target.value }))
            }
            disabled={saving || hasSessions}
            autoCapitalize="none"
            autoCorrect="off"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Durasi (menit)" htmlFor="ujian-durasi" error={fieldErrors.durasi_menit}>
            <Input
              id="ujian-durasi"
              type="number"
              min={1}
              max={180}
              step={1}
              value={form.durasi_menit}
              onChange={(event) =>
                setForm((current) => ({ ...current, durasi_menit: event.target.value }))
              }
              disabled={saving || hasSessions}
            />
          </Field>
          <Field label="Jadwal buka (WIB)" htmlFor="ujian-mulai" error={fieldErrors.window_start}>
            <Input
              id="ujian-mulai"
              type="datetime-local"
              value={form.window_start}
              onChange={(event) =>
                setForm((current) => ({ ...current, window_start: event.target.value }))
              }
              disabled={saving}
            />
          </Field>
          <Field label="Jadwal tutup (WIB)" htmlFor="ujian-selesai" error={fieldErrors.window_end}>
            <Input
              id="ujian-selesai"
              type="datetime-local"
              value={form.window_end}
              onChange={(event) =>
                setForm((current) => ({ ...current, window_end: event.target.value }))
              }
              disabled={saving}
            />
          </Field>
        </div>

        {exam && !hasSessions ? (
          <Field label="Status ujian" htmlFor="ujian-status">
            <Select
              id="ujian-status"
              value={form.status}
              onChange={(event) =>
                setForm((current) => ({ ...current, status: event.target.value as UjianStatus }))
              }
              disabled={saving}
            >
              <option value="DRAF">Draf (belum bisa dipakai)</option>
              <option value="AKTIF">Aktif (siswa bisa memakai token)</option>
              <option value="SELESAI">Selesai</option>
              <option value="DIBATALKAN">Dibatalkan</option>
            </Select>
          </Field>
        ) : null}
      </form>
    </Modal>
  );
}
