import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import type { GenerateTokenData, TokenRow, UjianAdmin } from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";
import { useIsDesktop } from "../lib/useMediaQuery";

const PAGE_SIZE = 8;

export function TokenCardsPage({ examId }: { examId: number }) {
  const isDesktop = useIsDesktop();
  const { navigate } = useRouter();
  const toast = useToast();
  const [exam, setExam] = useState<UjianAdmin | null>(null);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [qr, setQr] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // QR codes are encoded per visible page, never all at once (audit #11): with
  // 300 students the old code created 300 data-URLs on load and froze the tab.
  const [qrPending, setQrPending] = useState(false);
  const [printing, setPrinting] = useState(false);  const [printProgress, setPrintProgress] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const qrRef = useRef<Record<number, string>>({});
  const inFlightRef = useRef<Set<number>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [examData, tokenRows] = await Promise.all([
        api<UjianAdmin>(`/admin/ujian/${examId}`),
        api<TokenRow[]>(`/admin/ujian/${examId}/tokens`),
      ]);
      setExam(examData);
      setTokens(tokenRows);
      // A reload may bring new token ids, so drop any cached QR and start over.
      qrRef.current = {};
      setQr({});
      setPage(0);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Encodes one token into a PNG data URL shared by the screen and the print sheet. */
  const renderQr = useCallback(
    async (token: string): Promise<string> =>
      QRCode.toDataURL(token, {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 220,
        color: { dark: "#0A0A0A", light: "#FFFFFF" },
      }),
    [],
  );

  const rememberQr = useCallback((entries: ReadonlyArray<readonly [number, string]>): void => {
    if (entries.length === 0) {
      return;
    }
    const next = { ...qrRef.current };
    for (const [id, url] of entries) {
      next[id] = url;
    }
    qrRef.current = next;
    setQr(next);
  }, []);

  /** Encodes missing QRs in print-page batches instead of all at once (audit #11). */
  const prepareQr = useCallback(
    async (rows: TokenRow[], onProgress?: (done: number, total: number) => void): Promise<void> => {
      const missing = rows.filter(
        (row) =>
          row.token.length > 0 &&
          qrRef.current[row.id] === undefined &&
          !inFlightRef.current.has(row.id),
      );
      if (missing.length === 0) {
        return;
      }
      for (const row of missing) {
        inFlightRef.current.add(row.id);
      }
      let done = 0;
      try {
        for (let index = 0; index < missing.length; index += PAGE_SIZE) {
          const chunk = missing.slice(index, index + PAGE_SIZE);
          const entries = await Promise.all(
            chunk.map(async (row) => [row.id, await renderQr(row.token)] as const),
          );
          rememberQr(entries);
          done += chunk.length;
          onProgress?.(done, missing.length);
        }
      } finally {
        for (const row of missing) {
          inFlightRef.current.delete(row.id);
        }
      }
    },
    [rememberQr, renderQr],
  );

  // Only the rows on the current page get a QR up front; the remaining pages are
  // encoded when the teacher actually prints (audit #11).
  useEffect(() => {
    const rows = tokens.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const missing = rows.filter(
      (row) => row.token.length > 0 && qrRef.current[row.id] === undefined,
    );
    if (missing.length === 0) {
      return;
    }
    setQrPending(true);
    void prepareQr(rows)
      .catch(() => {
        toast.push("Sebagian QR gagal dibuat. Coba muat ulang halaman ini.", "error");
      })
      .finally(() => {
        setQrPending(false);
      });
  }, [tokens, page, prepareQr, toast]);

  const stats = useMemo(() => {
    const used = tokens.filter((row) => row.status === "TERPAKAI").length;
    return { total: tokens.length, used, remaining: tokens.length - used };
  }, [tokens]);

  const pages = useMemo(() => {
    const chunks: TokenRow[][] = [];
    for (let index = 0; index < tokens.length; index += PAGE_SIZE) {
      chunks.push(tokens.slice(index, index + PAGE_SIZE));
    }
    return chunks;
  }, [tokens]);

  const pageCount = Math.max(1, pages.length);
  const safePage = Math.min(page, pageCount - 1);
  const pageTokens = pages[safePage] ?? [];

  const generate = async (): Promise<void> => {
    setGenerating(true);
    try {
      const result = await api<GenerateTokenData>(`/admin/ujian/${examId}/tokens/generate`, {
        method: "POST",
        body: {},
      });
      toast.push(
        result.dibuat > 0
          ? `${result.dibuat} token baru dibuat. Siap dicetak.`
          : "Semua siswa di kelas ini sudah punya token.",
        result.dibuat > 0 ? "success" : "info",
      );
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setGenerating(false);
    }
  };

  const print = async (): Promise<void> => {
    if (tokens.length === 0) {
      return;
    }
    setPrinting(true);
    try {
      // The print sheet contains every page, so all QRs must exist before the
      // browser dialog opens. Encode them in page-sized batches and show progress.
      await prepareQr(tokens, (done, total) => {
        setPrintProgress(`Menyiapkan QR ${done} dari ${total}...`);
      });
      setPrintProgress(null);
      // Give React one frame to paint the images before printing.
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => resolve());
        });
      });
      window.print();
    } catch {
      toast.push("QR gagal disiapkan. Coba lagi.", "error");
    } finally {
      setPrinting(false);
      setPrintProgress(null);
    }
  };

  if (loading && !exam) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-text-2">
        <Spinner size={24} />
      </div>
    );
  }

  if (error && !exam) {
    return (
      <Card className="p-6">
        <EmptyState
          title="Tidak bisa memuat kartu token"
          description={error}
          action={<Button onClick={() => void load()}>Coba lagi</Button>}
        />
      </Card>
    );
  }

  if (!exam) {
    return null;
  }

  return (
    <div>
      <div className="no-print">
        <Button variant="ghost" size="sm" className="mb-3 -ml-2" onClick={() => navigate("/ujian")}>
          <Icon name="arrow-left" size={16} />
          Kembali ke daftar ujian
        </Button>
        <PageHeader
          title="Kartu Token"
          description={`${exam.judul} · ${exam.mapel}`}
          actions={
            <>
              <Button
                variant="secondary"
                onClick={() => void print()}
                loading={printing}
                disabled={tokens.length === 0 || qrPending}
              >
                <Icon name="printer" size={16} />
                Cetak kartu
              </Button>
              <Button onClick={() => void generate()} loading={generating}>
                <Icon name="plus" size={16} />
                Buat token
              </Button>
            </>
          }
        />

        <Card className="mb-4 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-[12px] uppercase tracking-[0.06em] text-text-2">Kelas</p>
              <p className="mt-1 text-[15px]">{exam.kelas_nama.join(", ") || "-"}</p>
            </div>
            <div>
              <p className="text-[12px] uppercase tracking-[0.06em] text-text-2">Jadwal</p>
              <p className="mt-1 text-[15px]">
                {formatDateTime(exam.window_start)} &ndash; {formatDateTime(exam.window_end)} WIB
              </p>
            </div>
            <div>
              <p className="text-[12px] uppercase tracking-[0.06em] text-text-2">Token</p>
              <p className="mt-1 text-[15px]">
                {stats.total} dibuat &middot; {stats.used} terpakai &middot; {stats.remaining} belum dipakai
              </p>
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-3 text-[12px] leading-5 text-text-2">
            Cetak lewat dialog print browser lalu pilih &ldquo;Simpan sebagai PDF&rdquo;. Setiap
            lembar A4 berisi 8 kartu token ujian. Token cadangan tidak dicetak di sini karena
            hanya diberikan pengawas saat ada siswa yang sesi ujiannya terkunci.
          </p>
        </Card>

        {tokens.length === 0 ? (
          <Card>
            <EmptyState
              icon="exam"
              title="Token belum dibuat"
              description="Buat token untuk semua siswa aktif di kelas yang ditugaskan. Token hanya ditampilkan di halaman ini."
              action={
                <Button onClick={() => void generate()} loading={generating}>
                  Buat token sekarang
                </Button>
              }
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            {isDesktop ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[15px]">
                <thead className="table-head">
                  <tr>
                    <th className="px-4 py-2.5">Siswa</th>
                    <th className="px-4 py-2.5">Kelas</th>
                    <th className="px-4 py-2.5">Token</th>
                    <th className="px-4 py-2.5">QR</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pageTokens.map((row) => (
                    <tr key={row.id} className="table-row">
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{row.nama_display}</p>
                        <p className="text-xs text-text-2">@{row.username}</p>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-text-2">{row.kelas_nama}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-mono text-[15px] tracking-[0.18em]">{row.token}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        {qr[row.id] ? (
                          <img src={qr[row.id]} alt={`QR ${row.nama_display}`} className="h-10 w-10" />
                        ) : (
                          <span className="text-xs text-text-2">-</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={row.status === "TERPAKAI" ? "primary" : "success"}>
                          {row.status === "TERPAKAI" ? "Terpakai" : "Belum dipakai"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            ) : (
            <div className="divide-y divide-border">
              {pageTokens.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium">{row.nama_display}</p>
                    <p className="text-xs text-text-2">{row.kelas_nama}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-[15px] tracking-[0.16em]">{row.token}</p>
                    <Badge tone={row.status === "TERPAKAI" ? "primary" : "success"}>
                      {row.status === "TERPAKAI" ? "Terpakai" : "Belum dipakai"}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
            )}
          </Card>
        )}

        {error ? (
          <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} />
        ) : null}

        {pageCount > 1 ? (
          <nav
            className="mt-3 flex items-center justify-between gap-3"
            aria-label="Halaman kartu token"
          >
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              disabled={safePage === 0}
            >
              <Icon name="chevron-right" size={14} style={{ transform: "rotate(180deg)" }} />
              Sebelumnya
            </Button>
            <p className="text-xs text-text-2">
              Halaman {safePage + 1} dari {pageCount}
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
              disabled={safePage >= pageCount - 1}
            >
              Berikutnya
              <Icon name="chevron-right" size={14} />
            </Button>
          </nav>
        ) : null}

        {printProgress ? (
          <p className="mt-3 flex items-center gap-2 text-xs text-text-2" role="status">
            <Spinner size={14} /> {printProgress}
          </p>
        ) : qrPending ? (
          <p className="mt-3 flex items-center gap-2 text-xs text-text-2" role="status">
            <Spinner size={14} /> Menyiapkan QR halaman ini...
          </p>
        ) : null}
      </div>

      <div className="hidden print:block">
        {pages.map((pageRows, pageIndex) => (
          <div key={pageIndex} className="print-page">
            <div className="mb-2 flex items-center justify-between border-b border-black pb-1">
              <div className="flex items-center gap-2">
                <LogoMarkPrint />
                <span className="text-[12px] font-semibold">UjianKu</span>
              </div>
              <div className="text-right">
                <p className="text-[12px] font-semibold">{exam.judul}</p>
                <p className="text-[9px]">
                  {exam.mapel} &middot; {exam.kelas_nama.join(", ")}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-[3mm]">
              {pageRows.map((row) => (
                <div
                  key={row.id}
                  className="token-card flex h-[61mm] break-inside-avoid flex-col justify-between rounded border border-black/60 p-[4mm]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.08em]">Kartu Token Ujian</p>
                      <p className="mt-1 text-[12px] font-semibold leading-4">{row.nama_display}</p>
                      <p className="text-[9px]">{row.kelas_nama}</p>
                    </div>
                    {qr[row.id] ? (
                      <img src={qr[row.id]} alt="" className="h-[19mm] w-[19mm]" />
                    ) : null}
                  </div>
                  <div>
                    <p className="text-[8px] uppercase tracking-[0.08em]">Token ujian</p>
                    <p className="font-mono text-[26px] font-semibold leading-none tracking-[0.16em]">
                      {row.token}
                    </p>
                  </div>
                  <div className="border-t border-dashed border-black/50 pt-1 text-[8px] leading-4">
                    <p>Token ini hanya berlaku untuk siswa tersebut.</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-1 text-[8px]">
              {exam.judul} &middot; halaman {pageIndex + 1} dari {pages.length}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function LogoMarkPrint() {
  return (
    <svg width="16" height="16" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#111111" />
      <rect x="17" y="13" width="27" height="38" rx="5.5" fill="none" stroke="#FFFFFF" strokeWidth="4" />
      <circle cx="29.5" cy="28" r="5.2" fill="none" stroke="#FFFFFF" strokeWidth="4" />
      <path d="M29.5 32.6v7.4" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
