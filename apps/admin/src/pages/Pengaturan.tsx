import { useCallback, useEffect, useState } from "react";
import {
  DEVICE_CHECK_MODES,
  DEVICE_CHECK_MODE_HINTS,
  DEVICE_CHECK_MODE_LABELS,
  MAX_BACKUP_TOKEN_MAX,
  MAX_BACKUP_TOKEN_MIN,
  MAX_EXIT_FORCED_MAX,
  MAX_EXIT_FORCED_MIN,
  MONITOR_POLL_SEC,
  type AppSettings,
  type DeviceCheckMode,
  type SettingsData,
} from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import {
  Button,
  Card,
  CardHeader,
  ErrorBanner,
  Field,
  Input,
  NoticeBanner,
  PageHeader,
  SegmentedControl,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";

interface SettingsForm {
  heartbeat_sec: string;
  offline_tolerance_sec: string;
  grace_submit_sec: string;
  max_exit_forced: number;
  min_battery_to_start: string;
  max_backup_token_per_sesi: number;
  device_check_mode: DeviceCheckMode;
}

function toForm(settings: AppSettings): SettingsForm {
  return {
    heartbeat_sec: String(settings.heartbeat_sec),
    offline_tolerance_sec: String(settings.offline_tolerance_sec),
    grace_submit_sec: String(settings.grace_submit_sec),
    max_exit_forced: settings.max_exit_forced,
    min_battery_to_start: String(settings.min_battery_to_start),
    max_backup_token_per_sesi: settings.max_backup_token_per_sesi,
    device_check_mode: settings.device_check_mode,
  };
}

function numberInRange(value: string, min: number, max: number): number | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}

function rangeOptions(min: number, max: number, suffix: string): Array<{ value: number; label: string }> {
  return Array.from({ length: max - min + 1 }, (_, index) => ({
    value: min + index,
    label: `${min + index} ${suffix}`,
  }));
}

const EXIT_OPTIONS = rangeOptions(MAX_EXIT_FORCED_MIN, MAX_EXIT_FORCED_MAX, "kali");
const BACKUP_OPTIONS = rangeOptions(MAX_BACKUP_TOKEN_MIN, MAX_BACKUP_TOKEN_MAX, "token");
const DEVICE_MODE_OPTIONS = DEVICE_CHECK_MODES.map((mode) => ({
  value: mode,
  label: DEVICE_CHECK_MODE_LABELS[mode],
}));

/** Numeric field error key → input id, so invalid settings focus inline. */
const NUMBER_FIELD_IDS: Record<string, string> = {
  heartbeat_sec: "set-heartbeat",
  offline_tolerance_sec: "set-offline",
  grace_submit_sec: "set-grace",
  min_battery_to_start: "set-battery",
};

type NumberField = keyof typeof NUMBER_FIELD_IDS;

export function PengaturanPage() {
  const toast = useToast();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<SettingsData>("/admin/settings");
      setForm(toForm(data.settings));
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateNumber = (key: NumberField, value: string): void => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const save = async (): Promise<void> => {
    if (!form) {
      return;
    }
    const heartbeat = numberInRange(form.heartbeat_sec, 60, 180);
    const offline = numberInRange(form.offline_tolerance_sec, 60, 1800);
    const grace = numberInRange(form.grace_submit_sec, 0, 600);
    const battery = numberInRange(form.min_battery_to_start, 0, 100);
    const nextErrors: Record<string, string | undefined> = {};
    if (heartbeat === null) {
      nextErrors.heartbeat_sec = "Isi angka 60–180.";
    }
    if (offline === null) {
      nextErrors.offline_tolerance_sec = "Isi angka 60–1800.";
    }
    if (grace === null) {
      nextErrors.grace_submit_sec = "Isi angka 0–600.";
    }
    if (battery === null) {
      nextErrors.min_battery_to_start = "Isi angka 0–100.";
    }
    setFieldErrors(nextErrors);
    if (heartbeat === null || offline === null || grace === null || battery === null) {
      const firstKey = Object.keys(nextErrors).find((key) => nextErrors[key]);
      if (firstKey) {
        document.getElementById(NUMBER_FIELD_IDS[firstKey] ?? "")?.focus();
      }
      return;
    }
    setSaving(true);
    try {
      const data = await api<SettingsData>("/admin/settings", {
        method: "PUT",
        body: {
          heartbeat_sec: heartbeat,
          offline_tolerance_sec: offline,
          grace_submit_sec: grace,
          max_exit_forced: form.max_exit_forced,
          min_battery_to_start: battery,
          max_backup_token_per_sesi: form.max_backup_token_per_sesi,
          device_check_mode: form.device_check_mode,
        },
      });
      setForm(toForm(data.settings));
      toast.push("Pengaturan disimpan. Berlaku untuk ujian berikutnya.", "success");
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading && !form) {
    return (
      <div className="flex justify-center py-16 text-text-2">
        <Spinner size={24} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Pengaturan"
        description="Dipakai server saat ujian berjalan. Khusus pemilik."
        actions={
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            <Icon name="refresh" size={16} />
            Muat ulang
          </Button>
        }
      />

      {error ? <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} /> : null}

      {form ? (
        <form
          className="grid gap-4 lg:grid-cols-[1fr_320px]"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="space-y-4">
            <Card>
              <CardHeader title="Perilaku ujian" description="Nilai berlaku untuk sesi berikutnya." />
              <div className="grid gap-4 p-4 sm:grid-cols-2">
                <Field
                  label="Jeda lapor perangkat (detik)"
                  hint="60–180. Bawaan 90."
                  htmlFor="set-heartbeat"
                  error={fieldErrors.heartbeat_sec}
                >
                  <Input
                    id="set-heartbeat"
                    type="number"
                    inputMode="numeric"
                    min={60}
                    max={180}
                    value={form.heartbeat_sec}
                    onChange={(event) => updateNumber("heartbeat_sec", event.target.value)}
                    disabled={saving}
                  />
                </Field>
                <Field
                  label="Toleransi offline (detik)"
                  hint="60–1800. Bawaan 300."
                  htmlFor="set-offline"
                  error={fieldErrors.offline_tolerance_sec}
                >
                  <Input
                    id="set-offline"
                    type="number"
                    inputMode="numeric"
                    min={60}
                    max={1800}
                    value={form.offline_tolerance_sec}
                    onChange={(event) => updateNumber("offline_tolerance_sec", event.target.value)}
                    disabled={saving}
                  />
                </Field>
                <Field
                  label="Tenggang kirim offline (detik)"
                  hint="0–600. Bawaan 120."
                  htmlFor="set-grace"
                  error={fieldErrors.grace_submit_sec}
                >
                  <Input
                    id="set-grace"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={600}
                    value={form.grace_submit_sec}
                    onChange={(event) => updateNumber("grace_submit_sec", event.target.value)}
                    disabled={saving}
                  />
                </Field>
                <Field
                  label="Baterai minimum untuk mulai (%)"
                  hint="Bawaan 20. Di bawah 10% selalu diblokir."
                  htmlFor="set-battery"
                  error={fieldErrors.min_battery_to_start}
                >
                  <Input
                    id="set-battery"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    value={form.min_battery_to_start}
                    onChange={(event) => updateNumber("min_battery_to_start", event.target.value)}
                    disabled={saving}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <SegmentedControl
                    label="Batas keluar paksa"
                    hint="Siswa terkunci setelah keluar aplikasi sebanyak ini. Bawaan 3."
                    value={form.max_exit_forced}
                    options={EXIT_OPTIONS}
                    onChange={(value) =>
                      setForm((current) => (current ? { ...current, max_exit_forced: value } : current))
                    }
                    disabled={saving}
                  />
                </div>
                <div className="sm:col-span-2">
                  <SegmentedControl
                    label="Token cadangan per sesi"
                    hint="Batas token cadangan yang bisa diterbitkan pengawas. Bawaan 3."
                    value={form.max_backup_token_per_sesi}
                    options={BACKUP_OPTIONS}
                    onChange={(value) =>
                      setForm((current) =>
                        current ? { ...current, max_backup_token_per_sesi: value } : current,
                      )
                    }
                    disabled={saving}
                  />
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Pemeriksaan perangkat"
                description="Menentukan seberapa ketat deteksi emulator, VM, root, dan aplikasi cloning."
              />
              <div className="space-y-3 p-4">
                <SegmentedControl
                  label="Mode pemeriksaan"
                  hint={DEVICE_CHECK_MODE_HINTS[form.device_check_mode]}
                  value={form.device_check_mode}
                  options={DEVICE_MODE_OPTIONS}
                  onChange={(value) =>
                    setForm((current) =>
                      current
                        ? { ...current, device_check_mode: value as DeviceCheckMode }
                        : current,
                    )
                  }
                  disabled={saving}
                />
                <p className="text-[12px] leading-5 text-text-2">
                  Pemeriksaan berjalan di layar persiapan ujian. Perangkat yang sangat
                  mencurigakan ditolak; kejanggalan kecil hanya dicatat untuk pengawas.
                </p>
              </div>
            </Card>

            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                Simpan pengaturan
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            <Card className="p-4">
              <h2 className="text-[14px] font-semibold">Catatan</h2>
              <ul className="mt-2 space-y-2 text-[12px] leading-5 text-text-2">
                <li className="flex gap-2">
                  <Icon name="monitor" size={14} />
                  Monitor diperbarui tiap {MONITOR_POLL_SEC} detik.
                </li>
                <li className="flex gap-2">
                  <Icon name="lock" size={14} />
                  Password disimpan sebagai hash; link form dienkripsi.
                </li>
                <li className="flex gap-2">
                  <Icon name="shield" size={14} />
                  Aktivitas tidak dapat diubah dan dihapus otomatis setelah 90 hari.
                </li>
              </ul>
            </Card>
            <NoticeBanner
              tone="info"
              message="Akun guru dikelola di halaman Akun, bukan di sini."
            />
          </div>
        </form>
      ) : null}
    </div>
  );
}
