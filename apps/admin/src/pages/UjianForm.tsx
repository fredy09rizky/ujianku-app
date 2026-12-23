import { useEffect, useMemo, useState } from "react";
import type { KelasRow, UjianAdmin } from "@ujianku/shared";
import { examIsEditable, isoToWibInput, wibInputToIso } from "@ujianku/shared";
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
} from "../components/ui";
import { Icon } from "../components/icons";

interface FormState {
  judul: string;
  mapel: string;
  kelas_ids: number[];
  link_form: string;
  window_start: string;
  window_end: string;
}

/** Error keys that do not share the input id (form ids are more descriptive). */
const FORM_ID_MAP: Record<string, string> = {
  kelas_ids: "ujian-kelas",
  link_form: "ujian-link",
  window_start: "ujian-mulai",
  window_end: "ujian-selesai",
};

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
  };
}

/**
 * Owner decision 18 Dec 2026: any HTTPS host is allowed (including a school's
 * own domain), but cleartext http and embedded user@host credentials are not.
 * Keep this rule identical to the server's `linkFormSchema`.
 */
function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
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
  // An active exam is frozen (owner decision 23 Dec 2026): the button that opens
  // this form is hidden for it, and this guard keeps a stale tab from offering
  // editable fields the server would reject with 409 anyway.
  const locked = Boolean(exam && !examIsEditable(exam.status));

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
    } else if (form.link_form.trim().length > 0 && !isHttpsUrl(form.link_form.trim())) {
      errors.link_form = "Link form harus URL https:// yang valid tanpa user@host.";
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
    if (firstError(errors)) {
      focusFirstError(errors, "ujian-", FORM_ID_MAP);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const windowStart = wibInputToIso(form.window_start);
      const windowEnd = wibInputToIso(form.window_end);
      if (exam) {
        const body: Record<string, unknown> = {
          judul: form.judul.trim(),
          mapel: form.mapel.trim(),
          kelas_ids: form.kelas_ids,
          window_start: windowStart,
          window_end: windowEnd,
        };
        if (form.link_form.trim()) {
          body.link_form = form.link_form.trim();
        }
        await api<UjianAdmin>(`/admin/ujian/${exam.id}`, { method: "PATCH", body });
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
        locked
          ? "Ujian sudah diaktifkan sehingga pengaturannya terkunci."
          : "Link form dienkripsi server dan tidak ditampilkan kembali."
      }
      onClose={onClose}
      dismissible={!saving}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {locked ? "Tutup" : "Batal"}
          </Button>
          {locked ? null : (
            <Button type="submit" form="ujian-form" loading={saving}>
              {exam ? "Simpan" : "Buat ujian"}
            </Button>
          )}
        </>
      }
    >
      <form
        id="ujian-form"
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        {locked ? (
          <NoticeBanner
            tone="warning"
            message={
              exam?.status === "DIBATALKAN"
                ? "Ujian ini sudah dibatalkan sehingga pengaturannya tidak bisa diubah."
                : "Ujian yang sudah diaktifkan tidak bisa diubah agar jawaban siswa tidak terganggu. Bila pengaturannya salah, gunakan tombol Batalkan lalu buat ujian baru."
            }
          />
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Judul ujian" htmlFor="ujian-judul" error={fieldErrors.judul} required>
            <Input
              id="ujian-judul"
              value={form.judul}
              onChange={(event) => setForm((current) => ({ ...current, judul: event.target.value }))}
              disabled={saving || locked}
              maxLength={160}
            />
          </Field>
          <Field label="Mata pelajaran" htmlFor="ujian-mapel" error={fieldErrors.mapel} required>
            <Input
              id="ujian-mapel"
              value={form.mapel}
              onChange={(event) => setForm((current) => ({ ...current, mapel: event.target.value }))}
              disabled={saving || locked}
              maxLength={80}
            />
          </Field>
        </div>

        <Field
          group
          id="ujian-kelas"
          label="Kelas"
          hint="Token hanya dibuat untuk siswa aktif di kelas ini."
          error={fieldErrors.kelas_ids}
          required
        >
          <CheckboxList
            options={kelas.map((item) => ({
              id: item.id,
              label: item.nama,
              caption: item.jurusan_kode,
            }))}
            selected={form.kelas_ids}
            onChange={toggleKelas}
            disabled={saving || locked || kelas.length === 0}
            emptyText="Belum ada kelas. Hubungi pemilik untuk membuat kelas."
          />
        </Field>

        <Field
          label={exam ? "Link form baru (opsional)" : "Link form"}
          hint={
            exam
              ? "Kosongkan untuk mempertahankan link lama. Link baru wajib https:// tanpa user@host."
              : "Google Forms, Microsoft Forms, atau domain HTTPS sekolah. Wajib https://; http ditolak."
          }
          htmlFor="ujian-link"
          error={fieldErrors.link_form}
          required={!exam}
        >
          <Input
            id="ujian-link"
            type="url"
            inputMode="url"
            value={form.link_form}
            onChange={(event) =>
              setForm((current) => ({ ...current, link_form: event.target.value }))
            }
            disabled={saving || locked}
            autoCapitalize="none"
            autoCorrect="off"
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Jadwal buka (WIB)" htmlFor="ujian-mulai" error={fieldErrors.window_start} required>
            <Input
              id="ujian-mulai"
              type="datetime-local"
              value={form.window_start}
              onChange={(event) =>
                setForm((current) => ({ ...current, window_start: event.target.value }))
              }
              disabled={saving || locked}
            />
          </Field>
          <Field label="Jadwal tutup (WIB)" htmlFor="ujian-selesai" error={fieldErrors.window_end} required>
            <Input
              id="ujian-selesai"
              type="datetime-local"
              value={form.window_end}
              onChange={(event) =>
                setForm((current) => ({ ...current, window_end: event.target.value }))
              }
              disabled={saving || locked}
            />
          </Field>
        </div>

        <div className="rounded-[8px] border border-border bg-surface px-3 py-3">
          <p className="flex items-start gap-2 text-[12px] leading-5 text-text-2">
            <span className="mt-1 shrink-0 text-text-2">
              <Icon name="lock" size={14} />
            </span>
            Batas waktu siswa = jadwal tutup (semua siswa berhenti di jam yang sama)
            {windowLength ? (
              <span className="tabular font-medium text-text"> &middot; durasi jadwal {windowLength}</span>
            ) : null}
            .
          </p>
        </div>
      </form>
    </Modal>
  );
}
