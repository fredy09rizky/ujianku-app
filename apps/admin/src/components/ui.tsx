import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/format";
import { useIsDesktop } from "../lib/useMediaQuery";
import { Icon, type IconName } from "./icons";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerGhost";
type ButtonSize = "sm" | "md";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "border border-transparent bg-primary text-on-primary hover:bg-primary-hover",
  secondary:
    "border border-border bg-bg text-text hover:border-border-strong hover:bg-surface-2",
  ghost: "border border-transparent text-text-2 hover:bg-surface-2 hover:text-text",
  danger: "border border-transparent bg-danger text-on-primary hover:bg-danger-hover",
  dangerGhost:
    "border border-transparent text-danger-text hover:bg-danger-bg hover:text-danger-text",
};

// 44px touch targets on phones; the desktop control heights are the 32/40 scale.
const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-11 gap-2 px-3 text-[13px] sm:h-8 sm:px-3",
  md: "h-11 gap-2 px-4 text-[14px] sm:h-10",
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
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-[8px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
    >
      {loading ? <Spinner size={15} /> : null}
      {children}
    </button>
  );
}

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <span
      role="status"
      aria-label="Memuat"
      className={cn(
        "inline-block animate-spin rounded-full border-2 border-current border-t-transparent",
        className,
      )}
      style={{ width: size, height: size }}
    />
  );
}

export function Card({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div {...props} className={cn("card", className)}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="truncate text-[14px] font-semibold tracking-[-0.01em]">{title}</h2>
        {description ? <p className="mt-1 text-[12px] text-text-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

const badgeTones = {
  neutral: "bg-surface text-text-2 border-border",
  primary: "bg-primary-subtle text-primary border-primary-border",
  // PLAN 12.2 provides `*-text` tokens for text on a coloured background.
  // Using the saturated status colour here fails the 4.5:1 contrast bar.
  success: "bg-success-bg text-success-text border-success-border",
  warning: "bg-warning-bg text-warning-text border-warning-border",
  danger: "bg-danger-bg text-danger-text border-danger-border",
  offline: "bg-offline-bg text-text-2 border-offline-border",
} as const;

export type BadgeTone = keyof typeof badgeTones;

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium leading-5",
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

interface FieldControlProps {
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
  group = false,
  required = false,
  id,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  htmlFor?: string;
  /** Renders fieldset/legend for a group of controls (e.g. checkbox lists). */
  group?: boolean;
  /** Shows the visible required marker next to the label. */
  required?: boolean;
  /** Focus target for a group control, since a fieldset has no input id. */
  id?: string;
}) {
  const hintId = useId();
  const errorId = useId();
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  const control =
    isValidElement<FieldControlProps>(children) && !group
      ? cloneElement(children as ReactElement<FieldControlProps>, {
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy,
        })
      : children;
  const content = (
    <>
      {control}
      {hint ? (
        <p id={hintId} className="mt-2 text-[12px] leading-5 text-text-2">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="mt-2 text-[12px] leading-5 text-danger-text">
          {error}
        </p>
      ) : null}
    </>
  );
  const labelNode = (
    <>
      {label}
      {required ? (
        <span className="ml-1 text-danger" aria-hidden="true">
          *
        </span>
      ) : null}
    </>
  );
  if (group) {
    return (
      <fieldset
        id={id}
        tabIndex={id ? -1 : undefined}
        className="min-w-0 outline-none"
        aria-invalid={error ? true : undefined}
      >
        <legend className="label">{labelNode}</legend>
        {content}
      </fieldset>
    );
  }
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>
        {labelNode}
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
    <select {...props} className={cn("input cursor-pointer pr-8", className)}>
      {children}
    </select>
  );
}

export interface CheckboxOption {
  id: number;
  label: string;
  caption?: string;
}

/** Multi-select class list shared by the exam form and the guru account form. */
export function CheckboxList({
  options,
  selected,
  onChange,
  disabled = false,
  emptyText,
}: {
  options: ReadonlyArray<CheckboxOption>;
  selected: ReadonlyArray<number>;
  onChange: (id: number) => void;
  disabled?: boolean;
  emptyText: string;
}) {
  if (options.length === 0) {
    return (
      <p className="rounded-[8px] border border-border bg-surface px-3 py-3 text-[13px] text-text-2">
        {emptyText}
      </p>
    );
  }
  const chosen = new Set(selected);
  return (
    <div className="scroll-thin grid max-h-56 gap-1 overflow-y-auto rounded-[8px] border border-border p-2 sm:grid-cols-2">
      {options.map((option) => (
        <label
          key={option.id}
          className={cn(
            "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[8px] px-2 py-2 text-[13px] hover:bg-surface",
            disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-primary"
            checked={chosen.has(option.id)}
            onChange={() => onChange(option.id)}
            disabled={disabled}
          />
          <span className="min-w-0">
            <span className="block truncate">{option.label}</span>
            {option.caption ? (
              <span className="block text-[12px] text-text-2">{option.caption}</span>
            ) : null}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Segmented control for small closed ranges (settings 1–3). */
export function SegmentedControl<T extends number | string>({
  label,
  hint,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const groupName = useId();
  return (
    <Field group label={label} hint={hint}>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex w-full rounded-[8px] border border-border bg-surface-2 p-1 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-1 sm:w-auto"
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <label
              key={String(option.value)}
              className={cn(
                "flex min-h-[44px] flex-1 cursor-pointer items-center justify-center rounded-[8px] px-4 text-[13px] font-medium transition-colors focus-within:ring-2 focus-within:ring-primary sm:min-h-[40px] sm:flex-none",
                active
                  ? "border border-border bg-bg text-text"
                  : "border border-transparent text-text-2 hover:text-text",
                disabled && "cursor-not-allowed opacity-60",
              )}
            >
              <input
                type="radio"
                name={groupName}
                className="sr-only"
                checked={active}
                onChange={() => onChange(option.value)}
                disabled={disabled}
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </Field>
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
  dismissible = true,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  /** False while a write is running so Escape/backdrop/X cannot hide it. */
  dismissible?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  }, [onClose, dismissible]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        if (dismissibleRef.current) {
          onCloseRef.current();
        }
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
    const previousOverflow = document.body.style.overflow;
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
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) {
    return null;
  }
  const widths = { sm: "max-w-[440px]", md: "max-w-[620px]", lg: "max-w-[840px]" };
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-overlay p-0 sm:items-center sm:p-6"
      onClick={() => {
        if (dismissible) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "shadow-overlay flex max-h-[92vh] w-full flex-col rounded-t-[16px] border border-border bg-bg supports-[height:100dvh]:max-h-[92dvh] sm:rounded-[16px]",
          widths[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[15px] font-semibold tracking-[-0.01em]">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 text-[13px] leading-5 text-text-2">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={!dismissible}
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-text-2 hover:bg-surface-2 hover:text-text disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
            aria-label="Tutup"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer ? <div className="modal-footer">{footer}</div> : null}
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
      dismissible={!loading}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-6 text-text-2">{description}</p>
    </Modal>
  );
}

const noticeStyles = {
  info: "border-primary-border bg-primary-subtle text-primary",
  success: "border-success-border bg-success-bg text-success-text",
  warning: "border-warning-border bg-warning-bg text-warning-text",
  danger: "border-danger-border bg-danger-bg text-danger-text",
} as const;

const noticeIcons: Record<keyof typeof noticeStyles, IconName> = {
  info: "info",
  success: "check",
  warning: "alert",
  danger: "alert",
};

export function NoticeBanner({
  tone = "info",
  message,
  action,
  className,
}: {
  tone?: keyof typeof noticeStyles;
  message: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-2 rounded-[8px] border px-3 py-3 text-[13px] leading-5 sm:flex-row sm:items-center sm:justify-between",
        noticeStyles[tone],
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <Icon name={noticeIcons[tone]} size={16} className="mt-1 shrink-0" />
        <span className="min-w-0 break-words">{message}</span>
      </div>
      {action ? <div className="shrink-0 sm:ml-2">{action}</div> : null}
    </div>
  );
}

/** Inline error banner with an optional retry action. */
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
    <NoticeBanner
      tone="danger"
      className={className}
      message={message}
      action={
        onRetry ? (
          <Button variant="secondary" size="sm" onClick={onRetry} className="shrink-0">
            {retryLabel}
          </Button>
        ) : undefined
      }
    />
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
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] bg-surface-2 text-text-2">
        <Icon name={icon} size={24} />
      </div>
      <h2 className="text-[14px] font-semibold">{title}</h2>
      {description ? (
        <p className="mt-1 max-w-md text-[13px] leading-5 text-text-2">{description}</p>
      ) : null}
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
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[20px] font-semibold tracking-[-0.02em] sm:text-[24px]">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-[13px] leading-5 text-text-2">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
      ) : null}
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
    neutral: "bg-surface-2 text-text-2",
    primary: "bg-primary-subtle text-primary",
    success: "bg-success-bg text-success-text",
    warning: "bg-warning-bg text-warning-text",
    danger: "bg-danger-bg text-danger-text",
  };
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-text-2">{label}</p>
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-[8px]", tones[tone])}>
          {icon}
        </span>
      </div>
      <p className="tabular mt-3 text-[24px] font-semibold leading-none tracking-[-0.02em]">
        {value}
      </p>
      {hint ? <p className="mt-2 text-[12px] leading-4 text-text-2">{hint}</p> : null}
    </Card>
  );
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  align?: "left" | "right";
  className?: string;
  cell: (row: T) => ReactNode;
}

function alignClass(align: "left" | "right" | undefined): string {
  return align === "right" ? "text-right" : "text-left";
}

/**
 * One table implementation for the whole admin: dense hairline rows on desktop,
 * cards below 768px. Each page supplies its own card renderer so the phone view
 * can prioritise the fields a teacher actually reads at a glance.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  card,
  caption,
}: {
  rows: ReadonlyArray<T>;
  columns: ReadonlyArray<Column<T>>;
  rowKey: (row: T) => string | number;
  card: (row: T) => ReactNode;
  caption?: string;
}) {
  const isDesktop = useIsDesktop();
  if (isDesktop) {
    return (
      <div className="scroll-thin overflow-x-auto">
        <table className="tabular w-full border-collapse text-left text-[13px]">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="table-head">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={cn(
                    "whitespace-nowrap px-4 py-3 text-[12px] font-medium",
                    alignClass(column.align),
                    column.className,
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="table-row">
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      "px-4 py-3 align-middle",
                      alignClass(column.align),
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="divide-y divide-border">
      {rows.map((row) => (
        <div key={rowKey(row)}>{card(row)}</div>
      ))}
    </div>
  );
}

export function Pagination({
  page,
  pageCount,
  onChange,
}: {
  page: number;
  pageCount: number;
  /** Zero-based page index. */
  onChange: (page: number) => void;
}) {
  if (pageCount <= 1) {
    return null;
  }
  return (
    <nav className="flex items-center justify-between gap-3" aria-label="Navigasi halaman">
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onChange(Math.max(0, page - 1))}
        disabled={page <= 0}
      >
        <Icon name="chevron-right" size={14} style={{ transform: "rotate(180deg)" }} />
        Sebelumnya
      </Button>
      {/* Both variants stay in the DOM for the responsive layout, so the short
          one is hidden from assistive tech: a screen reader must not announce
          "1 / 12 Halaman 1 dari 12". */}
      <p className="tabular text-center text-[12px] text-text-2">
        <span className="sm:hidden" aria-hidden="true">
          {page + 1} / {pageCount}
        </span>
        <span className="hidden sm:inline">
          Halaman {page + 1} dari {pageCount}
        </span>
      </p>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onChange(Math.min(pageCount - 1, page + 1))}
        disabled={page >= pageCount - 1}
      >
        Berikutnya
        <Icon name="chevron-right" size={14} />
      </Button>
    </nav>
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
    setItems((current) => [...current.slice(-2), { id, message, tone }]);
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
              "shadow-overlay pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-[12px] border px-4 py-3 text-[13px] leading-5",
              item.tone === "success" && "border-success-border bg-success-bg text-success-text",
              item.tone === "error" && "border-danger-border bg-danger-bg text-danger-text",
              item.tone === "info" && "border-border bg-bg text-text",
            )}
          >
            <span className="mt-1 shrink-0">
              {item.tone === "success" ? (
                <Icon name="check" size={16} />
              ) : item.tone === "error" ? (
                <Icon name="alert" size={16} />
              ) : (
                <Icon name="info" size={16} />
              )}
            </span>
            <span>{item.message}</span>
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
