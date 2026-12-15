import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListOrdered, Loader2 } from "lucide-react";
import { AlertSection } from "@/components/alerts/AlertSection";
import { ChartHint, StockChartRow, useChartToggle } from "@/components/alerts/StockChartRow";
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
};

const PREVIEW_ROWS = 20;
const price = (n: number | null) => (n === null ? "—" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);

/** F&O stocks ranked by direction, latest date only (Stocks_Analysis tab) */
export function FnoRanking() {
    const chart = useChartToggle();
    const [picked, setPicked] = useState<string | null>(null);
    const [showAll, setShowAll] = useState(false);
    const { data, isLoading, isError } = useQuery<{ date: string | null; stocks: Ranked[] }>({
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
    const list = stocks.filter((s) => s.direction === direction);
    const rows = showAll ? list : list.slice(0, PREVIEW_ROWS);

    return (
        <AlertSection
            id="fno-ranking"
            title="F&O Ranking"
            icon={ListOrdered}
            badge={data?.date ? `${data.date} · ${stocks.length}` : undefined}
            summary="F&O stocks ranked by probability, with entry, stop loss and target · latest date only"
        >
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground py-6">The ranking couldn't be loaded. Please try again later.</p>
            ) : stocks.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No ranked stocks in the sheet right now.</p>
            ) : (
                <>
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
                    <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0f172a]/50">
                        <table className="w-full text-sm min-w-[1180px]">
                            <thead className="text-[11px] font-black text-white/60 uppercase tracking-widest">
                                <tr className="border-b border-white/10">
                                    <th className="px-3 py-3 text-left">Date</th>
                                    <th className="px-3 py-3 text-right">Rank</th>
                                    <th className="px-3 py-3 text-left">Stock</th>
                                    <th className="px-3 py-3 text-right">Prob %</th>
                                    <th className="px-3 py-3 text-right">Close</th>
                                    <th className="px-3 py-3 text-right">Entry</th>
                                    <th className="px-3 py-3 text-right">Stop Loss</th>
                                    <th className="px-3 py-3 text-right">Target</th>
                                    <th className="px-3 py-3 text-right">R:R</th>
                                    <th className="px-3 py-3 text-right">Days</th>
                                    <th className="px-3 py-3 text-left">Reason</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((r) => (
                                    <Fragment key={r.symbol}>
                                        <tr onClick={() => chart.toggle(r.symbol)} className="group cursor-pointer border-b border-white/5 hover:bg-white/[0.03] tabular-nums">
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
                                            <td className="px-3 py-2.5 text-right text-white/80">{price(r.close)}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-amber-300">{price(r.entry)}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-rose-400">{price(r.stopLoss)}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-emerald-300">{price(r.target)}</td>
                                            <td className="px-3 py-2.5 text-right text-white/80">{r.rr ?? "—"}</td>
                                            <td className="px-3 py-2.5 text-right text-white/80">{r.days ?? "—"}</td>
                                            <td className="px-3 py-2.5 min-w-[300px] text-xs leading-relaxed text-white/70">{r.reason || "—"}</td>
                                        </tr>
                                        {chart.open === r.symbol && <StockChartRow symbol={r.symbol} colSpan={11} />}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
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
