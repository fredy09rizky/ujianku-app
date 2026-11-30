import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../lib/auth";
import { describeError } from "../lib/api";
import { useRouter } from "../lib/router";
import { Button, Card, Field, Input } from "../components/ui";
import { Logo } from "../components/Logo";
import { Icon } from "../components/icons";

export function LoginPage() {
  const { admin, login, message, clearMessage } = useAuth();
  const { navigate } = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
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
    if (!username.trim() || !password) {
      setError("Username dan password wajib diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate("/", { replace: true });
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 flex flex-col items-center text-center">
            <Logo size={52} withWordmark={false} />
            <h1 className="mt-4 text-[24px] font-semibold tracking-[-0.02em]">Masuk ke AdminUjian</h1>
            <p className="mt-1.5 max-w-xs text-sm text-text-2">
              Panggung guru: kelola ujian, awasi, arsipkan.
            </p>
          </div>
          <Card className="p-5 sm:p-6">
            {(message ?? error) ? (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2.5 text-[13px] text-danger-text"
              >
                <span className="mt-0.5 shrink-0">
                  <Icon name="alert" size={16} />
                </span>
                <span>{message ?? error}</span>
              </div>
            ) : null}
            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
              <Field label="Username" htmlFor="login-username">
                <Input
                  id="login-username"
                  name="username"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  disabled={submitting}
                  required
                />
              </Field>
              <Field label="Password" htmlFor="login-password">
                <Input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={submitting}
                  required
                />
              </Field>
              <Button type="submit" className="w-full" loading={submitting}>
                Masuk
              </Button>
            </form>
            <p className="mt-4 border-t border-border pt-3 text-[11px] leading-5 text-text-3">
              Satu akun guru hanya bisa aktif di satu perangkat. Masuk di perangkat lain akan
              mengeluarkan perangkat sebelumnya.
            </p>
          </Card>
          <p className="mt-6 text-center text-[11px] text-text-3">
            AdminUjian &middot; Ujian harian yang aman dan terkendali
          </p>
        </div>
      </div>
    </div>
  );
}
