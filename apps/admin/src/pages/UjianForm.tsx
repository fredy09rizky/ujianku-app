import { useEffect, useMemo, useState } from "react";
import type { KelasRow, UjianAdmin, UjianStatus } from "@ujianku/shared";
import { isoToWibInput, wibInputToIso } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { formatWindowLength } from "../lib/format";
import { focusFirstError, firstError, type FieldErrors } from "../lib/formErrors";
import {
  Button,
  CheckboxList,
  ErrorBanner,
  Field,
  Input,
  Modal,
  NoticeBanner,
  Select,
} from "../components/ui";
import { Icon } from "../components/icons";

interface FormState {
  judul: string;
  mapel: string;
  kelas_ids: number[];
  link_form: string;
  window_start: string;
  window_end: string;
  status: UjianStatus;
}

function defaultWindow(): { start: string; end: string } {
  const start = new Date(Date.now() + 30 * 60 * 1000);
  const end = new Date(Date.now() + 150 * 60 * 1000);
  return { start: isoToWibInput(start.toISOString()), end: isoToWibInput(end.toISOString()) };
}

function emptyForm(): FormState {
  const fallback = defaultWindow();
  return {
    judul: "",
    mapel: "",
    kelas_ids: [],
    link_form: "",
    window_start: fallback.start,
    window_end: fallback.end,
    status: "DRAF",
  };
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
  const [form, setForm] = useState<FormState>(emptyForm);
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
        window_start: isoToWibInput(exam.window_start),
        window_end: isoToWibInput(exam.window_end),
        status: exam.status,
      });
    } else {
      setForm(emptyForm());
    }
  }, [open, exam]);

  const windowLength = useMemo(() => {
    try {
      return formatWindowLength(
        wibInputToIso(form.window_start),
        wibInputToIso(form.window_end),
      );
    } catch {
      return null;
    }
  }, [form.window_start, form.window_end]);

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
            window_start: windowStart,
            window_end: windowEnd,
          },
        });
        onSaved("Ujian dibuat. Aktifkan agar token dibuat otomatis.");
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
      title={exam ? "Ubah ujian" : "Buat ujian"}
      description={
        hasSessions
          ? "Ujian sudah dipakai siswa. Hanya jadwal yang bisa diubah."
          : "Link form dienkripsi server dan tidak ditampilkan kembali."
      }
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="ujian-form" loading={saving}>
            {exam ? "Simpan" : "Buat ujian"}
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
          <NoticeBanner
            tone="warning"
            message="Hanya jadwal buka dan tutup yang bisa diubah. Untuk menghentikan ujian, gunakan tombol Batalkan."
          />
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
          label="Kelas"
          hint="Token hanya dibuat untuk siswa aktif di kelas ini."
          error={fieldErrors.kelas_ids}
        >
          <CheckboxList
            options={kelas.map((item) => ({
              id: item.id,
              label: item.nama,
              caption: item.jurusan_kode,
            }))}
            selected={form.kelas_ids}
            onChange={toggleKelas}
            disabled={saving || hasSessions || kelas.length === 0}
            emptyText="Belum ada kelas. Hubungi pemilik untuk membuat kelas."
          />
        </Field>

        <Field
          label={exam ? "Link form baru (opsional)" : "Link form"}
          hint={
            exam
              ? "Kosongkan untuk mempertahankan link lama."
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

        <div className="grid gap-4 sm:grid-cols-2">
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

        <div className="rounded-[8px] border border-border bg-surface px-3 py-2.5">
          <p className="flex items-start gap-2 text-[12px] leading-5 text-text-2">
            <span className="mt-0.5 shrink-0 text-text-2">
              <Icon name="lock" size={14} />
            </span>
            Batas waktu siswa = jadwal tutup (semua siswa berhenti di jam yang sama)
            {windowLength ? (
              <span className="tabular font-medium text-text"> &middot; jendela {windowLength}</span>
            ) : null}
            .
          </p>
        </div>

        {exam && !hasSessions ? (
          <>
            <Field label="Status ujian" htmlFor="ujian-status">
              <Select
                id="ujian-status"
                value={form.status}
                onChange={(event) =>
                  setForm((current) => ({ ...current, status: event.target.value as UjianStatus }))
                }
                disabled={saving}
              >
                <option value="DRAF">Draf</option>
                <option value="AKTIF">Aktif</option>
                <option value="SELESAI">Selesai</option>
                <option value="DIBATALKAN">Dibatalkan</option>
              </Select>
            </Field>
            {form.status === "AKTIF" && exam.status === "DRAF" ? (
              <NoticeBanner
                tone="info"
                message="Saat disimpan, ujian aktif dan token siswa dibuat otomatis."
              />
            ) : null}
          </>
        ) : null}
      </form>
    </Modal>
  );
}
