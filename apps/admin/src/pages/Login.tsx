import { useEffect, useState, type FormEvent } from "react";
import { ADMIN_TAGLINE, ADMIN_NAME } from "@ujianku/shared";
import { useAuth } from "../lib/auth";
import { describeError } from "../lib/api";
import { focusFirstError, type FieldErrors } from "../lib/formErrors";
import { useRouter } from "../lib/router";
import { Button, Card, ErrorBanner, Field, Input, NoticeBanner } from "../components/ui";
import { Logo } from "../components/Logo";

export function LoginPage() {
  const { admin, login, message, clearMessage } = useAuth();
  const { navigate } = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (admin) {
      navigate("/", { replace: true });
    }
  }, [admin, navigate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);
    clearMessage();
    const validation: FieldErrors = {};
    if (!username.trim()) {
      validation.username = "Username wajib diisi.";
    }
    if (!password) {
      validation.password = "Password wajib diisi.";
    }
    setFieldErrors(validation);
    if (validation.username || validation.password) {
      focusFirstError(validation, "login-");
      return;
    }
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate("/", { replace: true });
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      // Never keep the password in component state after a submit attempt.
      setPassword("");
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-7 flex flex-col items-center text-center">
            <Logo size={48} withWordmark={false} />
            <h1 className="mt-4 text-[24px] font-semibold tracking-[-0.02em]">
              Masuk ke AdminUjian
            </h1>
            <p className="mt-2 text-[13px] text-text-2">{ADMIN_TAGLINE}</p>
          </div>
          <Card className="p-5 sm:p-6">
            {message ? (
              <NoticeBanner className="mb-4" tone="info" message={message} />
            ) : error ? (
              <ErrorBanner className="mb-4" message={error} />
            ) : null}
            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
              <Field label="Username" htmlFor="login-username" error={fieldErrors.username} required>
                <Input
                  id="login-username"
                  name="username"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    setFieldErrors((current) => ({ ...current, username: undefined }));
                  }}
                  autoCapitalize="none"
                  autoCorrect="off"
                  disabled={submitting}
                />
              </Field>
              <Field label="Password" htmlFor="login-password" error={fieldErrors.password} required>
                <Input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setFieldErrors((current) => ({ ...current, password: undefined }));
                  }}
                  disabled={submitting}
                />
              </Field>
              <Button type="submit" className="w-full" loading={submitting}>
                Masuk
              </Button>
            </form>
            <p className="mt-4 border-t border-border pt-3 text-[12px] leading-5 text-text-2">
              Satu akun hanya aktif di satu perangkat.
            </p>
          </Card>
          <p className="mt-6 text-center text-[12px] text-text-2">{ADMIN_NAME}</p>
        </div>
      </div>
    </div>
  );
}
