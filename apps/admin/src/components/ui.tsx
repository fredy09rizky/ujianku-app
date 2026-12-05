import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useId,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/format";
import { Icon, type IconName } from "./icons";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover",
  secondary: "border border-border bg-bg text-text hover:bg-surface",
  ghost: "text-text-2 hover:bg-surface hover:text-text",
  danger: "bg-danger text-white hover:bg-danger-hover",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-11 px-3 text-[13px]",
  md: "h-11 px-4 text-[15px]",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  className,
  children,
  disabled,
  ...props
}: ComponentProps<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      type={props.type ?? "button"}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[8px] font-medium transition-colors",
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
    >
      {loading ? <Spinner size={16} /> : null}
      {children}
    </button>
  );
}

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <span
      role="status"
      className={cn("inline-block animate-spin rounded-full border-2 border-current border-t-transparent", className)}
      style={{ width: size, height: size }}
      aria-label="Memuat"
    />
  );
}

export function Card({
  className,
  children,
  ...props
}: ComponentProps<"div">) {
  return (
    <div {...props} className={cn("card", className)}>
      {children}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "primary" | "success" | "warning" | "danger" | "offline";
  children: ReactNode;
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-surface text-text-2 border-border",
    primary: "bg-primary-subtle text-primary border-primary-border",
    // PLAN 12.2 provides `*-text` tokens for text on a coloured background.
    // Using the saturated status colour here fails the 4.5:1 contrast bar.
    success: "bg-success-bg text-success-text border-success-border",
    warning: "bg-warning-bg text-warning-text border-warning-border",
    danger: "bg-danger-bg text-danger-text border-danger-border",
    offline: "bg-offline-bg text-text-2 border-offline-border",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium leading-5",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
  group = false,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  htmlFor?: string;
  /** Renders fieldset/legend for a group of controls (e.g. checkbox lists). */
  group?: boolean;
}) {
  const content = (
    <>
      {children}
      {hint ? <p className="mt-1.5 text-xs text-text-2">{hint}</p> : null}
      {error ? <p className="mt-1.5 text-xs text-danger-text">{error}</p> : null}
    </>
  );
  if (group) {
    return (
      <fieldset className="min-w-0">
        <legend className="label">{label}</legend>
        {content}
      </fieldset>
    );
  }
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {content}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={cn("input", className)} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select {...props} className={cn("input pr-8", className)}>
      {children}
    </select>
  );
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      // Minimal focus trap: keep keyboard navigation inside the dialog.
      const container = dialogRef.current;
      if (!container) {
        return;
      }
      const focusable = container.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) {
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !container.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !container.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Prefer the first form control; the close button comes first in DOM order,
    // so an unconditional querySelector would start focus on "Tutup".
    const container = dialogRef.current;
    const firstField = container?.querySelector<HTMLElement>(
      'input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
    );
    const fallback = container?.querySelector<HTMLElement>("button:not([disabled])");
    (firstField ?? fallback)?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) {
    return null;
  }
  const widths = { sm: "max-w-[420px]", md: "max-w-[620px]", lg: "max-w-[840px]" };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6">
      <div
        ref={dialogRef}
        className={cn(
          "flex max-h-[92vh] w-full flex-col rounded-t-[16px] border border-border bg-bg shadow-[0_24px_48px_-12px_rgba(0,0,0,0.18)] sm:rounded-[16px]",
          widths[size],
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            <h2 id={titleId} className="text-[17px] font-semibold tracking-[-0.01em]">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-[15px] text-text-2">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-[8px] text-text-2 hover:bg-surface hover:text-text"
            aria-label="Tutup"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Ya, lanjutkan",
  tone = "primary",
  loading = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: "primary" | "danger";
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[15px] leading-6 text-text-2">{description}</p>
    </Modal>
  );
}

/**
 * Inline error banner. Replaces the ~13 hand-copied variants that had drifted in
 * padding and colour between pages.
 */
export function ErrorBanner({
  message,
  onRetry,
  retryLabel = "Coba lagi",
  className,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-2 rounded-[8px] border border-danger-border bg-danger-bg px-3 py-2.5 text-[13px] text-danger-text sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
        <span className="break-words">{message}</span>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry} className="shrink-0">
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon = "document",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[12px] bg-surface text-text-2">
        <Icon name={icon} size={24} />
      </div>
      <h2 className="text-[15px] font-medium">{title}</h2>
      {description ? <p className="mt-1 max-w-md text-[15px] text-text-2">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] sm:text-[24px]">{title}</h1>
        {description ? <p className="mt-1 text-[15px] text-text-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "neutral",
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "neutral" | "primary" | "success" | "warning" | "danger";
  icon: ReactNode;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-surface text-text-2",
    primary: "bg-primary-subtle text-primary",
    success: "bg-success-bg text-success-text",
    warning: "bg-warning-bg text-warning-text",
    danger: "bg-danger-bg text-danger-text",
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.06em] text-text-2">{label}</p>
          <p className="mt-2 text-[24px] font-semibold leading-none tracking-[-0.02em]">{value}</p>
          {hint ? <p className="mt-2 text-xs text-text-2">{hint}</p> : null}
        </div>
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-[8px]", tones[tone])}>
          {icon}
        </span>
      </div>
    </Card>
  );
}

type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const ToastContext = createContext<{ push: (message: string, tone?: ToastTone) => void } | null>(
  null,
);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const timersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const push = useCallback((message: string, tone: ToastTone = "info") => {
    counter.current += 1;
    const id = counter.current;
    setItems((current) => [...current.slice(-3), { id, message, tone }]);
    const timer = window.setTimeout(() => {
      timersRef.current.delete(timer);
      setItems((current) => current.filter((item) => item.id !== id));
    }, tone === "error" ? 8000 : 4200);
    timersRef.current.add(timer);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:px-6">
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-[12px] border px-3.5 py-3 text-[15px] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.2)]",
              item.tone === "success" && "border-success-border bg-success-bg text-success-text",
              item.tone === "error" && "border-danger-border bg-danger-bg text-danger-text",
              item.tone === "info" && "border-border bg-bg text-text",
            )}
          >
            <span className="mt-0.5 shrink-0">
              {item.tone === "success" ? (
                <Icon name="check" size={16} />
              ) : item.tone === "error" ? (
                <Icon name="alert" size={16} />
              ) : (
                <Icon name="clock" size={16} />
              )}
            </span>
            <span className="leading-5">{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): { push: (message: string, tone?: ToastTone) => void } {
  const value = useContext(ToastContext);
  if (!value) {
    throw new Error("useToast harus dipakai di dalam ToastProvider");
  }
  return value;
}
