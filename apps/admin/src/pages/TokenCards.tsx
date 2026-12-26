import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  canManageExam,
  EXAM_TOKEN_BATCH_MAX,
  type GenerateTokenData,
  type ReissueTokenData,
  type TokenRow,
  type UjianAdmin,
} from "@ujianku/shared";
import { api, describeError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDateTime, formatWindowLength } from "../lib/format";
import { useRouter } from "../lib/router";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  ErrorBanner,
  Input,
  NoticeBanner,
  PageHeader,
  Pagination,
  Spinner,
  useToast,
  type Column,
} from "../components/ui";
import { Icon } from "../components/icons";
import { ExamPhaseBadge } from "../components/badges";
import { LogoMark } from "../components/Logo";

const PAGE_SIZE = 8;

export function TokenCardsPage({ examId }: { examId: number }) {
  const { navigate } = useRouter();
  const { admin } = useAuth();
  const toast = useToast();
  const [exam, setExam] = useState<UjianAdmin | null>(null);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [qr, setQr] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [reissuingId, setReissuingId] = useState<number | null>(null);
  const [reissued, setReissued] = useState<{ nama: string; token: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // QR codes only exist for the printed sheet now; the screen table dropped the
  // QR column because it wasted space (owner decision 7 Dec 2026).
  const [printing, setPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState<string | null>(null);
  // The 30-page print sheet is mounted only while a print job runs. Keeping 240
  // cards + QR <img> nodes in the DOM all the time made the page heavy and forced
  // every QR to be encoded on first visit; a teacher who never prints paid for it.
  const [printSheetOpen, setPrintSheetOpen] = useState(false);
  const printTimerRef = useRef<number | null>(null);
  const [page, setPage] = useState(0);
  // A class can have 240+ students, so the teacher needs to find one card fast:
  // filter nama/username/kelas/token locally (no extra server request).
  const [query, setQuery] = useState("");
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

  /** Encodes one token into a PNG data URL used only by the print sheet. */
  const renderQr = useCallback(async (token: string): Promise<string> => {
    // Loaded on demand so the QR encoder stays out of the initial admin chunk;
    // it is only needed when the teacher prints cards.
    const QRCode = (await import("qrcode")).default;
    return QRCode.toDataURL(token, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 220,
      color: { dark: "#0A0A0A", light: "#FFFFFF" },
    });
  }, []);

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

  /** Next paint: lets the progress text update between QR batches. */
  const nextFrame = useCallback(
    (): Promise<void> =>
      new Promise((resolve) => {
        window.requestAnimationFrame(() => resolve());
      }),
    [],
  );

  /** Unmounts the print sheet and clears its safety timer. */
  const closePrintSheet = useCallback((): void => {
    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
      printTimerRef.current = null;
    }
    setPrintSheetOpen(false);
  }, []);

  useEffect(
    () => () => {
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
    },
    [],
  );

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
          // Yield to the browser so the progress line repaints between batches
          // instead of freezing the page until all 240 QR codes are ready.
          if (done < missing.length) {
            await nextFrame();
          }
        }
      } finally {
        for (const row of missing) {
          inFlightRef.current.delete(row.id);
        }
      }
    },
    [nextFrame, rememberQr, renderQr],
  );

  const stats = useMemo(() => {
    const used = tokens.filter((row) => row.status === "TERPAKAI").length;
    return { total: tokens.length, used, remaining: tokens.length - used };
  }, [tokens]);

  const hasQuery = query.trim().length > 0;
  const visibleTokens = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return tokens;
    }
    return tokens.filter((row) =>
      [row.nama_display, row.username, row.kelas_nama, row.token].some((value) =>
        value.toLowerCase().includes(needle),
      ),
    );
  }, [query, tokens]);

  // A new search almost always shrinks the list; start from the first page so the
  // teacher does not land on an empty page 12.
  useEffect(() => {
    setPage(0);
  }, [query]);

  const pages = useMemo(() => {
    const chunks: TokenRow[][] = [];
    for (let index = 0; index < visibleTokens.length; index += PAGE_SIZE) {
      chunks.push(visibleTokens.slice(index, index + PAGE_SIZE));
    }
    return chunks;
  }, [visibleTokens]);

  const pageCount = Math.max(1, pages.length);
  const safePage = Math.min(page, pageCount - 1);
  const pageTokens = pages[safePage] ?? [];

  const generate = async (): Promise<void> => {
    setGenerating(true);
    try {
      let dibuat = 0;
      let sisa = 1;
      let attempts = 0;
      while (sisa > 0 && attempts < 50) {
        const result = await api<GenerateTokenData>(
          `/admin/ujian/${examId}/tokens/generate`,
          { method: "POST", body: { count: EXAM_TOKEN_BATCH_MAX } },
        );
        dibuat += result.dibuat;
        sisa = result.sisa;
        attempts += 1;
        if (result.dibuat === 0) {
          break;
        }
      }
      toast.push(
        dibuat > 0
          ? `${dibuat} token baru dibuat.`
          : "Semua siswa di kelas ini sudah punya token.",
        dibuat > 0 ? "success" : "info",
      );
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setGenerating(false);
    }
  };

  /**
   * T4 rescue path (owner decision 24 Dec 2026): a student whose token was
   * consumed but who never got a session (refused during claim) cannot be helped
   * by the backup token, because that needs a session. This re-issues the exam
   * token for that one student and shows the new one immediately.
   */
  const reissue = async (row: TokenRow): Promise<void> => {
    setReissuingId(row.siswa_id);
    try {
      const result = await api<ReissueTokenData>(
        `/admin/ujian/${examId}/tokens/reissue`,
        { method: "POST", body: { siswa_id: row.siswa_id } },
      );
      setReissued({ nama: row.nama_display, token: result.token });
      toast.push(`Token baru untuk ${row.nama_display} dibuat.`, "success");
      await load();
    } catch (caught) {
      toast.push(describeError(caught), "error");
    } finally {
      setReissuingId(null);
    }
  };

  const print = async (): Promise<void> => {
    if (visibleTokens.length === 0) {
      return;
    }
    setPrinting(true);
    // Mount the print sheet only now; it is unmounted again once the browser
    // reports `afterprint`, so a normal page visit never carries 30 print pages
    // (and their QR images) in the DOM.
    setPrintSheetOpen(true);
    printTimerRef.current = window.setTimeout(closePrintSheet, 60_000);
    try {
      // Wait for React to mount the page containers before filling them.
      await nextFrame();
      await nextFrame();
      // The print sheet follows the current search (printing 30 pages when the
      // teacher only needs one card is a waste). All QRs for the printed rows
      // must exist before the browser dialog opens; encode in page-sized batches.
      await prepareQr(visibleTokens, (done, total) => {
        setPrintProgress(`Menyiapkan QR ${done} dari ${total}...`);
      });
      setPrintProgress(null);
      // Two frames: one for the QR <img> nodes to mount, one for the browser to
      // paint them. Printing a page whose images are not painted yet yields blank
      // QR codes in the PDF.
      await nextFrame();
      await nextFrame();
      const handleAfterPrint = (): void => closePrintSheet();
      window.addEventListener("afterprint", handleAfterPrint, { once: true });
      try {
        window.print();
      } finally {
        // Browsers that do not fire `afterprint` release the sheet via the timer.
        // Remove the listener only when the timer fired first; `once` otherwise.
        window.setTimeout(() => {
          window.removeEventListener("afterprint", handleAfterPrint);
        }, 61_000);
      }
    } catch {
      closePrintSheet();
      toast.push("QR gagal disiapkan. Coba lagi.", "error");
    } finally {
      setPrinting(false);
      setPrintProgress(null);
    }
  };

  if (loading && !exam) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-text-2">
        <Spinner size={24} />
        <Button variant="secondary" onClick={() => navigate("/ujian")}>
          Kembali
        </Button>
      </div>
    );
  }

  if (error && !exam) {
    return (
      <Card>
        <EmptyState
          icon="alert"
          title="Tidak bisa memuat kartu token"
          description={error}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button onClick={() => void load()}>Coba lagi</Button>
              <Button variant="secondary" onClick={() => navigate("/ujian")}>
                Kembali
              </Button>
            </div>
          }
        />
      </Card>
    );
  }

  if (!exam) {
    return null;
  }

  const isDraft = exam.status === "DRAF";
  /** Tokens for later-added students only make sense while the exam is active. */
  const canGenerate =
    exam.status === "AKTIF" && admin !== null && canManageExam(admin, exam);
  const windowLength = formatWindowLength(exam.window_start, exam.window_end);
  // Shared by the desktop table and the mobile card so the "tanpa sesi" rescue
  // action (T4) is not lost below 768px.
  const tanpaSesiActions = (row: TokenRow) =>
    row.tanpa_sesi ? (
      <>
        <Badge tone="warning">Terpakai, tanpa sesi</Badge>
        {canGenerate ? (
          <Button
            variant="secondary"
            size="sm"
            loading={reissuingId === row.siswa_id}
            disabled={reissuingId !== null}
            onClick={() => void reissue(row)}
          >
            Terbitkan token baru
          </Button>
        ) : null}
      </>
    ) : null;

  const columns: ReadonlyArray<Column<TokenRow>> = [
    {
      key: "siswa",
      header: "Siswa",
      cell: (row) => (
        <div>
          <p className="font-medium">{row.nama_display}</p>
          <p className="font-mono text-[12px] text-text-2">@{row.username}</p>
        </div>
      ),
    },
    {
      key: "kelas",
      header: "Kelas",
      cell: (row) => <span className="text-[12px] text-text-2">{row.kelas_nama}</span>,
    },
    {
      key: "token",
      header: "Token",
      cell: (row) => (
        <span className="font-mono text-[14px] font-medium tracking-[0.14em]">{row.token}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={row.status === "TERPAKAI" ? "primary" : "success"}>
            {row.status === "TERPAKAI" ? "Terpakai" : "Belum dipakai"}
          </Badge>
          {tanpaSesiActions(row)}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="no-print">
        <Button variant="ghost" size="sm" className="mb-2 -ml-2" onClick={() => navigate("/ujian")}>
          <Icon name="arrow-left" size={16} />
          Kembali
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
                disabled={visibleTokens.length === 0}
              >
                <Icon name="printer" size={16} />
                Cetak kartu
              </Button>
              {canGenerate ? (
                <Button onClick={() => void generate()} loading={generating}>
                  <Icon name="plus" size={16} />
                  Buat token
                </Button>
              ) : null}
            </>
          }
        />

        <Card className="mb-4 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <ExamPhaseBadge fase={exam.fase} />
            <span className="text-[12px] text-text-2">{exam.kelas_nama.join(", ") || "-"}</span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-[12px] text-text-2">Jadwal</p>
              <p className="tabular mt-1 text-[13px]">
                {formatDateTime(exam.window_start)} &ndash; {formatDateTime(exam.window_end)} WIB
                {windowLength ? (
                  <span className="text-text-2"> &middot; {windowLength}</span>
                ) : null}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-2">Token</p>
              <p className="tabular mt-1 text-[13px]">
                {stats.total} dibuat &middot; {stats.used} terpakai &middot; {stats.remaining}{" "}
                belum dipakai
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-2">Batas waktu siswa</p>
              <p className="mt-1 text-[13px]">Jam tutup ujian</p>
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-2.5 text-[12px] leading-5 text-text-2">
            Cetak lewat dialog print browser, pilih &ldquo;Simpan sebagai PDF&rdquo;. Setiap lembar
            A4 berisi 8 kartu. Token cadangan tidak dicetak di sini. Lembar cetak disiapkan saat
            tombol Cetak ditekan.
            {hasQuery ? " Hanya hasil pencarian yang dicetak." : ""}
          </p>
        </Card>

        {reissued ? (
          <NoticeBanner
            className="mb-4"
            tone="success"
            message={`Token baru untuk ${reissued.nama}: ${reissued.token}. Sampaikan ke siswa; token lama sudah tidak berlaku.`}
            action={
              <Button variant="secondary" size="sm" onClick={() => setReissued(null)}>
                Tutup
              </Button>
            }
          />
        ) : null}

        {isDraft ? (
          <NoticeBanner
            className="mb-4"
            tone="info"
            message="Token dibuat otomatis saat ujian diaktifkan. Aktifkan ujian di daftar ujian, lalu kembali ke halaman ini."
            action={
              <Button variant="secondary" size="sm" onClick={() => navigate("/ujian")}>
                Ke daftar ujian
              </Button>
            }
          />
        ) : null}

        {error ? (
          <ErrorBanner className="mb-4" message={error} onRetry={() => void load()} />
        ) : null}

        {tokens.length > 0 ? (
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="w-full sm:max-w-sm">
              <label className="label" htmlFor="cari-token">
                Cari
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-2">
                  <Icon name="search" size={16} />
                </span>
                <Input
                  id="cari-token"
                  className="pl-9"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  // The visible <label> already names this field; a second
                  // aria-label would make a screen reader announce it twice.
                  placeholder="Nama, username, kelas, atau token"
                />
              </div>
            </div>
            <p className="text-[12px] text-text-2" role="status">
              {hasQuery
                ? `Menampilkan ${visibleTokens.length} dari ${tokens.length} siswa`
                : `${tokens.length} siswa`}
            </p>
          </div>
        ) : null}

        {tokens.length === 0 ? (
          <Card>
            <EmptyState
              icon="exam"
              title="Token belum dibuat"
              description={
                isDraft
                  ? "Token dibuat otomatis saat ujian diaktifkan."
                  : canGenerate
                    ? "Buat token untuk semua siswa aktif di kelas ini. Untuk siswa yang ditambahkan setelahnya, tekan Buat token."
                    : "Ujian tidak aktif sehingga token tidak bisa dibuat lagi."
              }
              action={
                isDraft ? (
                  <Button onClick={() => navigate("/ujian")}>Ke daftar ujian</Button>
                ) : canGenerate ? (
                  <Button onClick={() => void generate()} loading={generating}>
                    Buat token
                  </Button>
                ) : undefined
              }
            />
          </Card>
        ) : visibleTokens.length === 0 ? (
          <Card>
            <EmptyState
              icon="search"
              title="Tidak ada token yang cocok"
              description="Tidak ada siswa yang cocok dengan kata kunci itu. Ubah kata kunci atau hapus pencarian untuk melihat semua siswa."
              action={
                <Button variant="secondary" onClick={() => setQuery("")}>
                  Hapus pencarian
                </Button>
              }
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <CardHeader
              title="Daftar token"
              description={
                hasQuery
                  ? `${visibleTokens.length} dari ${tokens.length} siswa`
                  : `${tokens.length} siswa`
              }
            />
            <DataTable
              caption="Token ujian per siswa"
              rows={pageTokens}
              columns={columns}
              rowKey={(row) => row.id}
              card={(row) => (
                <div className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium">{row.nama_display}</p>
                      <p className="truncate text-[12px] text-text-2">{row.kelas_nama}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-[14px] font-medium tracking-[0.14em]">
                        {row.token}
                      </p>
                      <Badge tone={row.status === "TERPAKAI" ? "primary" : "success"}>
                        {row.status === "TERPAKAI" ? "Terpakai" : "Belum dipakai"}
                      </Badge>
                    </div>
                  </div>
                  {row.tanpa_sesi ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {tanpaSesiActions(row)}
                    </div>
                  ) : null}
                </div>
              )}
            />
          </Card>
        )}

        {visibleTokens.length > 0 ? (
          <div className="mt-3">
            <Pagination page={safePage} pageCount={pageCount} onChange={setPage} />
          </div>
        ) : null}

        {printProgress ? (
          <p className="mt-3 flex items-center gap-2 text-[12px] text-text-2" role="status">
            <Spinner size={14} /> {printProgress}
          </p>
        ) : null}
      </div>

      {printSheetOpen ? (
        <div className="hidden print:block">
          {pages.map((pageRows, pageIndex) => (
          <div key={pageIndex} className="print-page">
            <div className="mb-2 flex items-center justify-between border-b border-black pb-1">
              <div className="flex items-center gap-2">
                <LogoMark size={16} mono />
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
      ) : null}
    </div>
  );
}
