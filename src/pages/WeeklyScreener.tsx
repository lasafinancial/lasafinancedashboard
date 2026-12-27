import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowDown, ArrowUp, ArrowUpDown, CalendarRange, Loader2 } from "lucide-react";
import { AlertSection } from "@/components/alerts/AlertSection";
import { ChartHint, StockChartRow, useChartToggle } from "@/components/alerts/StockChartRow";
import { NoMatch, useStockSearch } from "@/components/alerts/StockSearch";
import { getApiUrl } from "@/config/api";
import { useAuth } from "@/context/AuthContext";

type Row = {
    symbol: string;
    cells: string[];
    /** Sortable column letter -> its value */
    sortValues?: Record<string, number | string | null>;
    currentPrice: number | null;
    /** live: EOD 'current' tab; eod: latest EOD close; scan: the sheet's own close from the scan week */
    priceSource: "live" | "eod" | "scan" | null;
    priceDate: string | null;
    nearBase?: boolean;
};
type WeeklyData = {
    tab: string;
    columns: { col: string; label: string }[];
    symbolColumn: string;
    priceColumn: string;
    sortColumns?: string[];
    latestDate: string | null;
    nearBasePct?: number;
    rows: Row[];
};

const price = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const isNumeric = (s: string) => /^[-+₹]?\s*[\d,]*\.?\d+\s*[%x]?$/i.test(s);

/** The latest week's stocks from the Weekly-Backtest workbook, with the latest price (admin only).
 *  embedded: shown as a section of the Alerts page rather than as its own page. */
function WeeklyStocks({ embedded = false }: { embedded?: boolean }) {
    const { user, isAdmin } = useAuth();
    const chart = useChartToggle();
    const search = useStockSearch();
    // Sheet order until the heading is clicked: highest first, then lowest first, then back to sheet order
    const [sort, setSort] = useState<{ col: string; dir: "desc" | "asc" } | null>(null);
    const toggleSort = (col: string) =>
        setSort((s) => (s?.col !== col ? { col, dir: "desc" } : s.dir === "desc" ? { col, dir: "asc" } : null));
    const { data, isLoading, isError } = useQuery<WeeklyData>({
        queryKey: ["weekly-screener", user?.uid],
        enabled: !!user && isAdmin,
        queryFn: async () => {
            // The server returns the data only to admins, so send the sign-in token
            const token = await user!.getIdToken();
            const res = await fetch(getApiUrl("/api/weekly-screener"), { headers: { Authorization: `Bearer ${token}` } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 15 * 60 * 1000,
        refetchInterval: 15 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const all = useMemo(() => data?.rows ?? [], [data]);
    const columns = data?.columns ?? [];
    const sorted = useMemo(() => {
        if (!sort) return all;
        return [...all].sort((a, b) => {
            const va = a.sortValues?.[sort.col] ?? null;
            const vb = b.sortValues?.[sort.col] ?? null;
            // Rows without a value always go last
            if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
            const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
            return sort.dir === "desc" ? -c : c;
        });
    }, [all, sort]);
    const rows = sorted.filter((r) => search.match(r.symbol, ...r.cells));
    // Right-align the price and any column whose values are numbers
    const right = columns.map(
        (c, i) => c.col === data?.priceColumn || (all.some((r) => r.cells[i]) && all.every((r) => !r.cells[i] || isNumeric(r.cells[i])))
    );
    // The chart hint goes in the stock column, or the first one if the stock isn't a shown column
    const hintCol = Math.max(0, columns.findIndex((c) => c.col === data?.symbolColumn));

    const nearPct = data?.nearBasePct ?? 2;
    const body = isLoading ? (
        <div className="flex justify-center py-24 bg-[#0f172a]/50 border border-white/5 rounded-xl">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
    ) : isError || !data ? (
        <div className="flex flex-col items-center justify-center py-24 text-center bg-[#0f172a]/50 border border-white/5 rounded-xl">
            <AlertCircle className="w-12 h-12 text-muted-foreground/30 mb-3" />
            <h3 className="text-sm font-black text-white mb-1 uppercase tracking-widest">Data unavailable</h3>
            <p className="text-xs text-muted-foreground">The screener couldn't be loaded. Please try again later.</p>
        </div>
    ) : all.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6">No stocks in the sheet right now.</p>
    ) : (
        <>
            {search.box}
            {rows.length === 0 ? (
                <NoMatch q={search.q} />
            ) : (
                <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[980px]">
                        <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr>
                                {columns.map((c, i) => {
                                    const align = right[i] ? "text-right" : "text-left";
                                    if (!data.sortColumns?.includes(c.col)) return <th key={c.col} className={`px-3 py-3 ${align}`}>{c.label}</th>;
                                    const dir = sort?.col === c.col ? sort.dir : null;
                                    const SortIcon = dir === "desc" ? ArrowDown : dir === "asc" ? ArrowUp : ArrowUpDown;
                                    return (
                                        <th
                                            key={c.col}
                                            className={`px-3 py-3 ${align}`}
                                            aria-sort={dir === "desc" ? "descending" : dir === "asc" ? "ascending" : "none"}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => toggleSort(c.col)}
                                                className={`inline-flex items-center gap-1 uppercase tracking-widest hover:text-white ${dir ? "text-primary" : ""}`}
                                            >
                                                {c.label}
                                                <SortIcon className="w-3 h-3 shrink-0" />
                                            </button>
                                        </th>
                                    );
                                })}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => {
                                const key = `${r.symbol}-${all.indexOf(r)}`;
                                return (
                                    <Fragment key={key}>
                                        <tr onClick={() => chart.toggle(key)} className={`group cursor-pointer border-b border-white/5 tabular-nums ${r.nearBase ? "bg-emerald-500/25 hover:bg-emerald-500/30" : "hover:bg-white/[0.03]"}`}>
                                            {columns.map((c, i) => (
                                                <td key={c.col} className={`px-3 py-2.5 ${right[i] ? "text-right" : "text-left"} ${i === hintCol ? "font-black text-white" : "text-white/80"}`}>
                                                    {c.col === data.priceColumn ? (
                                                        <>
                                                            <span className={`font-bold ${r.priceSource === "scan" ? "text-white/60" : "text-white"}`}>{r.currentPrice === null ? "—" : price(r.currentPrice)}</span>
                                                            {r.priceSource === "eod" && <p className="text-[10px] text-muted-foreground">EOD close{r.priceDate ? ` · ${r.priceDate}` : ""}</p>}
                                                            {r.priceSource === "scan" && r.priceDate && (
                                                                <p className="text-[10px] text-amber-300/80 whitespace-nowrap">Scan close · {shortDate(r.priceDate)}</p>
                                                            )}
                                                        </>
                                                    ) : i === hintCol ? (
                                                        <span className="inline-flex items-center gap-2">
                                                            {r.cells[i] || "—"}
                                                            <ChartHint open={chart.open === key} />
                                                        </span>
                                                    ) : (
                                                        r.cells[i] || "—"
                                                    )}
                                                </td>
                                            ))}
                                        </tr>
                                        {chart.open === key && <StockChartRow symbol={r.symbol} colSpan={columns.length} />}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </>
    );

    if (embedded)
        return (
            <AlertSection
                id="weekly-screener"
                title="Weekly Screener"
                icon={CalendarRange}
                badge={data?.latestDate ? `${formatDate(data.latestDate)} · ${all.length}` : undefined}
                summary={`Latest scan week with the latest available price · green when within ${nearPct}% of base low · click OBV or F&O to sort`}
            >
                {body}
            </AlertSection>
        );

    return (
        <div className="min-h-screen bg-[#020617] text-foreground selection:bg-primary/30 font-sans">
            <div className="relative container mx-auto px-4 py-8">
                <h1 className="text-3xl font-bold tracking-tight text-white mb-2">
                    Weekly <span className="text-indigo-400">Screener</span>
                </h1>
                <p className="text-[15px] text-muted-foreground mb-2">Stocks from the latest week in the sheet, with the latest available price. Green rows are within {nearPct}% of the base low.</p>
                {data?.latestDate && (
                    <p className="text-[13px] text-muted-foreground/60 mb-3">
                        {data.tab} · week of {formatDate(data.latestDate)} · {all.length} stocks
                    </p>
                )}
                <p className="text-xs font-semibold text-amber-400/90 mb-6">No Buy/Sell Recommendations</p>

                {body}
                <p className="mt-8 pt-6 border-t border-white/5 text-[11px] text-muted-foreground/60 leading-relaxed max-w-5xl">
                    Screener results are generated algorithmically and are for educational and informational purposes only. They are not a recommendation to buy, sell or hold any security. Lasa Research Services (Analyst: Dheeraj Sogani), SEBI Registered Research Analyst, Reg. No. INH000030144.
                </p>
            </div>
        </div>
    );
}

/** The Weekly Screener page */
export function WeeklyScreener() {
    return <WeeklyStocks />;
}

/** The same list as a section of the Alerts page */
export function WeeklyScreenerSection() {
    return <WeeklyStocks embedded />;
}

export default WeeklyScreener;
