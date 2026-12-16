import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, ListOrdered, Loader2 } from "lucide-react";
import { AlertSection } from "@/components/alerts/AlertSection";
import { ChartHint, StockChartRow, useChartToggle } from "@/components/alerts/StockChartRow";
import { NoMatch, useStockSearch } from "@/components/alerts/StockSearch";
import { getApiUrl } from "@/config/api";

type Ranked = {
    date: string;
    rank: number;
    symbol: string;
    sector: string;
    direction: string;
    prob: number | null;
    close: number | null;
    entry: number | null;
    stopLoss: number | null;
    target: number | null;
    rr: number | null;
    days: number | null;
    reason: string;
    ema9?: number | null;
    ema20?: number | null;
    d9?: number | null;
    d20?: number | null;
    near9?: boolean;
    near20?: boolean;
};

const PREVIEW_ROWS = 20;
const pct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);
/** (Target - Current Price) / Current Price, in %. Current Price is the sheet's close, else its entry. */
const targetPct = (r: Ranked) => {
    const cur = r.close ?? r.entry;
    return cur && r.target !== null ? ((r.target - cur) / cur) * 100 : null;
};
type SortKey = "rr" | "target";
const SORT_VALUE: Record<SortKey, (r: Ranked) => number | null> = { rr: (r) => r.rr, target: targetPct };
const price = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

/** F&O stocks ranked by direction, latest date only (Stocks_Analysis tab) */
export function FnoRanking() {
    const chart = useChartToggle();
    const [picked, setPicked] = useState<string | null>(null);
    const [showAll, setShowAll] = useState(false);
    // Sheet rank order until a sortable heading is clicked: first click highest first, second lowest first, third back to rank
    const [sort, setSort] = useState<{ key: SortKey; dir: "desc" | "asc" } | null>(null);
    const toggleSort = (key: SortKey) =>
        setSort((s) => (s?.key !== key ? { key, dir: "desc" } : s.dir === "desc" ? { key, dir: "asc" } : null));
    const { data, isLoading, isError } = useQuery<{ date: string | null; stocks: Ranked[]; nearEmaPct?: number }>({
        queryKey: ["fno-ranking"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/fno-ranking"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        staleTime: 15 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const stocks = data?.stocks ?? [];
    const directions = [...new Set(stocks.map((s) => s.direction))];
    const direction = picked && directions.includes(picked) ? picked : directions[0];
    const search = useStockSearch();
    const filtered = stocks.filter((s) => s.direction === direction && search.match(s.symbol, s.sector));
    const list = sort
        ? [...filtered].sort((a, b) => {
              const va = SORT_VALUE[sort.key](a);
              const vb = SORT_VALUE[sort.key](b);
              // Rows without a value always go last
              if (va === null || vb === null) return va === null ? (vb === null ? 0 : 1) : -1;
              return sort.dir === "desc" ? vb - va : va - vb;
          })
        : filtered;
    const SortTh = ({ k, label }: { k: SortKey; label: string }) => {
        const Icon = sort?.key !== k ? ArrowUpDown : sort.dir === "desc" ? ArrowDown : ArrowUp;
        return (
            <th className="px-3 py-3 text-right whitespace-nowrap" aria-sort={sort?.key === k ? (sort.dir === "desc" ? "descending" : "ascending") : "none"}>
                <button type="button" onClick={() => toggleSort(k)} className={`inline-flex items-center gap-1 uppercase tracking-widest hover:text-white ${sort?.key === k ? "text-primary" : ""}`}>
                    {label}
                    <Icon className="w-3 h-3" />
                </button>
            </th>
        );
    };
    const rows = showAll ? list : list.slice(0, PREVIEW_ROWS);

    return (
        <AlertSection
            id="fno-ranking"
            title="F&O Ranking"
            icon={ListOrdered}
            badge={data?.date ? `${data.date} · ${stocks.length}` : undefined}
            summary={`F&O stocks ranked by probability, with entry, stop loss, target and weekly EMA 9 / EMA 20 · green when EMA 9 is above EMA 20 · EMA % in amber when within ${data?.nearEmaPct ?? 2}% · latest date only`}
        >
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground py-6">The ranking couldn't be loaded. Please try again later.</p>
            ) : stocks.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No ranked stocks in the sheet right now.</p>
            ) : (
                <>
                    {search.box}
                    <div className="flex flex-wrap gap-2 mb-3">
                        {directions.map((d) => (
                            <button
                                key={d}
                                type="button"
                                aria-pressed={d === direction}
                                onClick={() => {
                                    setPicked(d);
                                    setShowAll(false);
                                }}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                                    d === direction ? "border-primary/50 bg-primary/15 text-primary" : "border-white/10 text-white/60 hover:text-white"
                                }`}
                            >
                                {d} ({stocks.filter((s) => s.direction === d).length})
                            </button>
                        ))}
                    </div>
                    {list.length === 0 ? (
                        <NoMatch q={search.q} />
                    ) : (
                    <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                        <table className="w-full text-sm min-w-[1280px]">
                            <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                                <tr>
                                    <th className="px-3 py-3 text-left">Date</th>
                                    <th className="px-3 py-3 text-right">Rank</th>
                                    <th className="px-3 py-3 text-left">Stock</th>
                                    <th className="px-3 py-3 text-right">Prob %</th>
                                    <th className="px-3 py-3 text-right whitespace-nowrap">Current Price</th>
                                    <th className="px-3 py-3 text-right whitespace-nowrap">EMA 9 (W)</th>
                                    <th className="px-3 py-3 text-right whitespace-nowrap">EMA 20 (W)</th>
                                    <th className="px-3 py-3 text-right">Stop Loss</th>
                                    <th className="px-3 py-3 text-right">Target</th>
                                    <SortTh k="target" label="Target %" />
                                    <SortTh k="rr" label="R:R" />
                                    <th className="px-3 py-3 text-left">Reason</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((r) => (
                                    <Fragment key={r.symbol}>
                                        <tr onClick={() => chart.toggle(r.symbol)} className={`group cursor-pointer border-b border-white/5 tabular-nums ${
                                                r.ema9 != null && r.ema20 != null && r.ema9 > r.ema20 ? "bg-emerald-500/25 hover:bg-emerald-500/30" : "hover:bg-white/[0.03]"
                                            }`}>
                                            <td className="px-3 py-2.5 whitespace-nowrap text-white/80">{r.date}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-white/80">{r.rank}</td>
                                            <td className="px-3 py-2.5 whitespace-nowrap">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-black text-white">{r.symbol}</span>
                                                    <ChartHint open={chart.open === r.symbol} />
                                                </div>
                                                <p className="text-[10px] text-muted-foreground">{r.sector}</p>
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-bold text-white">{r.prob ?? "—"}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-white">{price(r.close ?? r.entry)}</td>
                                            {([[r.ema9, r.d9, r.near9], [r.ema20, r.d20, r.near20]] as const).map(([ema, d, near], k) => (
                                                <td key={k} className="px-3 py-2.5 text-right whitespace-nowrap">
                                                    <span className="text-white/80">{price(ema)}</span>
                                                    <p className={`text-[10px] ${near ? "text-amber-300 font-bold" : "text-muted-foreground"}`}>{pct(d)}</p>
                                                </td>
                                            ))}
                                            <td className="px-3 py-2.5 text-right font-bold text-rose-400">{price(r.stopLoss)}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-emerald-300">{price(r.target)}</td>
                                            {(() => {
                                                const t = targetPct(r);
                                                return <td className={`px-3 py-2.5 text-right font-bold ${t === null ? "text-white/40" : t >= 0 ? "text-emerald-300" : "text-rose-400"}`}>{pct(t)}</td>;
                                            })()}
                                            <td className="px-3 py-2.5 text-right text-white/80">{r.rr ?? "—"}</td>
                                            <td className="px-3 py-2.5 min-w-[300px] text-xs leading-relaxed text-white/70">{r.reason || "—"}</td>
                                        </tr>
                                        {chart.open === r.symbol && <StockChartRow symbol={r.symbol} colSpan={12} />}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    )}
                    {list.length > PREVIEW_ROWS && (
                        <button type="button" onClick={() => setShowAll((s) => !s)} className="mt-3 text-xs font-bold text-primary hover:underline">
                            {showAll ? `Show top ${PREVIEW_ROWS}` : `Show all ${list.length}`}
                        </button>
                    )}
                </>
            )}
        </AlertSection>
    );
}
