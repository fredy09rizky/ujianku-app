import { useEffect, useState } from "react";
import { ADMIN_PASSWORD_MIN_LENGTH, adminPasswordProblem } from "@ujianku/shared";
import { useAuth } from "../lib/auth";
import { changeOwnPassword, describeError } from "../lib/api";
import { focusFirstError, firstError, type FieldErrors } from "../lib/formErrors";
import { useRouter } from "../lib/router";
import { Button, ErrorBanner, Field, Input, Modal } from "./ui";

/**
 * Self password change for every account type. The server always ends the
 * session afterwards, so the SPA logs out and returns to the login screen with
 * a success message instead of pretending the session still works.
 */
export function ChangePasswordModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { admin, logout } = useAuth();
  const { navigate } = useRouter();
  const [lama, setLama] = useState("");
  const [baru, setBaru] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setLama("");
      setBaru("");
      setKonfirmasi("");
      setError(null);
      setFieldErrors({});
    }
  }, [open]);

  const submit = async (): Promise<void> => {
    const errors: FieldErrors = {};
    if (!lama) {
      errors.lama = "Password lama wajib diisi.";
    }
    // Owner decision 18 Dec 2026: admin passwords are at least 12 characters
    // and must not be a common password or contain the account username.
    const passwordProblem = adminPasswordProblem(baru, admin?.username);
    if (passwordProblem) {
      errors.baru = passwordProblem;
    }
    if (baru !== konfirmasi) {
      errors.konfirmasi = "Konfirmasi password tidak sama.";
    }
    setFieldErrors(errors);
    if (firstError(errors)) {
      focusFirstError(errors, "pw-");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await changeOwnPassword({ password_lama: lama, password_baru: baru });
      onClose();
      // The server already ended every session; the logout message is the one
      // banner the teacher sees on the login screen. A toast here would be lost
      // with the unmounted page (or shown twice) and looked like a failure.
      await logout("Password berhasil diubah. Silakan masuk kembali.");
      navigate("/login", { replace: true });
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLama("");
      setBaru("");
      setKonfirmasi("");
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Ubah password saya"
      description="Setelah password diubah, semua sesi akun ini berakhir dan harus masuk kembali."
      onClose={onClose}
      dismissible={!saving}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="password-form" loading={saving}>
            Simpan password
          </Button>
        </>
      }
    >
      <form
        id="password-form"
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? <ErrorBanner message={error} /> : null}
        <Field label="Password lama" htmlFor="pw-lama" error={fieldErrors.lama} required>
          <Input
            id="pw-lama"
            type="password"
            autoComplete="current-password"
            value={lama}
            onChange={(event) => setLama(event.target.value)}
            disabled={saving}
          />
        </Field>
        <Field
          label="Password baru"
          htmlFor="pw-baru"
          hint={`Minimal ${ADMIN_PASSWORD_MIN_LENGTH} karakter; jangan memuat username.`}
          error={fieldErrors.baru}
          required
        >
          <Input
            id="pw-baru"
            type="password"
            autoComplete="new-password"
            value={baru}
            onChange={(event) => setBaru(event.target.value)}
            disabled={saving}
          />
        </Field>
        <Field
          label="Ulangi password baru"
          htmlFor="pw-konfirmasi"
          error={fieldErrors.konfirmasi}
          required
        >
          <Input
            id="pw-konfirmasi"
            type="password"
            autoComplete="new-password"
            value={konfirmasi}
            onChange={(event) => setKonfirmasi(event.target.value)}
            disabled={saving}
          />
        </Field>
      </form>
    </Modal>
  );
}
