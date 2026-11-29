import { useCallback, useEffect, useMemo, useState } from "react";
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
  PageHeader,
  Spinner,
  useToast,
} from "../components/ui";
import { Icon } from "../components/icons";
import { Logo } from "../components/Logo";

const PAGE_SIZE = 8;

export function TokenCardsPage({ examId }: { examId: number }) {
  const { navigate } = useRouter();
  const toast = useToast();
  const [exam, setExam] = useState<UjianAdmin | null>(null);
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [qr, setQr] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);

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
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    const withTokens = tokens.filter((row) => row.token.length > 0);
    if (withTokens.length === 0) {
      setQr({});
      return;
    }
    setQrLoading(true);
    Promise.all(
      withTokens.map(async (row) => {
        const dataUrl = await QRCode.toDataURL(row.token, {
          errorCorrectionLevel: "M",
          margin: 1,
          width: 220,
          color: { dark: "#0A0A0A", light: "#FFFFFF" },
        });
        return [row.id, dataUrl] as const;
      }),
    )
      .then((entries) => {
        if (!cancelled) {
          setQr(Object.fromEntries(entries));
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.push("Sebagian QR gagal dibuat. Coba muat ulang.", "error");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setQrLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tokens, toast]);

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

  const print = (): void => {
    if (qrLoading) {
      toast.push("QR masih disiapkan. Tunggu sebentar.", "info");
      return;
    }
    window.print();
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
              <Button variant="secondary" onClick={print} disabled={tokens.length === 0 || qrLoading}>
                <Icon name="printer" size={16} />
                Cetak kartu
              </Button>
              <Button onClick={() => void generate()} loading={generating}>
                <Icon name="plus" size={16} />
                Generate token
              </Button>
            </>
          }
        />

        <Card className="mb-4 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.06em] text-text-3">Kelas</p>
              <p className="mt-1 text-sm">{exam.kelas_nama.join(", ") || "-"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.06em] text-text-3">Jadwal</p>
              <p className="mt-1 text-sm">
                {formatDateTime(exam.window_start)} &ndash; {formatDateTime(exam.window_end)} WIB
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.06em] text-text-3">Token</p>
              <p className="mt-1 text-sm">
                {stats.total} dibuat &middot; {stats.used} terpakai &middot; {stats.remaining} belum
              </p>
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-3 text-[11px] leading-5 text-text-3">
            Cetak lewat dialog print browser lalu pilih &ldquo;Simpan sebagai PDF&rdquo;. Setiap
            lembar A4 berisi 8 kartu. Baris token cadangan diisi manual oleh pengawas.
          </p>
        </Card>

        {tokens.length === 0 ? (
          <Card>
            <EmptyState
              icon="exam"
              title="Token belum dibuat"
              description="Generate token untuk semua siswa aktif di kelas yang ditugaskan. Token hanya ditampilkan di halaman ini."
              action={
                <Button onClick={() => void generate()} loading={generating}>
                  Generate token sekarang
                </Button>
              }
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="hidden md:block">
              <table className="w-full text-left text-sm">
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
                  {tokens.map((row) => (
                    <tr key={row.id} className="table-row">
                      <td className="px-4 py-2.5">
                        <p className="font-medium">{row.nama_display}</p>
                        <p className="text-xs text-text-3">@{row.username}</p>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-text-2">{row.kelas_nama}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-mono text-[15px] tracking-[0.18em]">{row.token}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        {qr[row.id] ? (
                          <img src={qr[row.id]} alt={`QR ${row.nama_display}`} className="h-10 w-10" />
                        ) : (
                          <span className="text-xs text-text-3">-</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={row.status === "TERPAKAI" ? "primary" : "success"}>
                          {row.status === "TERPAKAI" ? "Terpakai" : "Belum"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-border md:hidden">
              {tokens.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{row.nama_display}</p>
                    <p className="text-xs text-text-3">{row.kelas_nama}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-[14px] tracking-[0.16em]">{row.token}</p>
                    <Badge tone={row.status === "TERPAKAI" ? "primary" : "success"}>
                      {row.status === "TERPAKAI" ? "Terpakai" : "Belum"}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {qrLoading ? (
          <p className="mt-3 flex items-center gap-2 text-xs text-text-2">
            <Spinner size={14} /> Menyiapkan QR untuk kartu cetak...
          </p>
        ) : null}
      </div>

      <div className="hidden print:block">
        {pages.map((pageTokens, pageIndex) => (
          <div key={pageIndex} className="print-page">
            <div className="mb-2 flex items-center justify-between border-b border-black pb-1">
              <div className="flex items-center gap-2">
                <LogoMarkPrint />
                <span className="text-[10px] font-semibold">UjianKu</span>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold">{exam.judul}</p>
                <p className="text-[9px]">
                  {exam.mapel} &middot; {exam.kelas_nama.join(", ")}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-[3mm]">
              {pageTokens.map((row) => (
                <div
                  key={row.id}
                  className="token-card flex h-[61mm] break-inside-avoid flex-col justify-between rounded border border-black/60 p-[4mm]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[9px] uppercase tracking-[0.08em]">Kartu Token Ujian</p>
                      <p className="mt-1 text-[11px] font-semibold leading-4">{row.nama_display}</p>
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
                    <p>Token cadangan: ____________________ (diisi pengawas)</p>
                    <p>Jangan bagikan token ini kepada siswa lain.</p>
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
