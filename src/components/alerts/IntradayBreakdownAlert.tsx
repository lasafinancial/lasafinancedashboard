import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Loader2, TrendingDown } from "lucide-react";
import { AlertSection } from "@/components/alerts/AlertSection";
import { ChartHint, StockChartRow, useChartToggle } from "@/components/alerts/StockChartRow";
import { NoMatch, useStockSearch } from "@/components/alerts/StockSearch";
import { getApiUrl } from "@/config/api";

type Data = {
    headers: string[];
    dates: { dateMs: number; label: string; count: number }[];
    rows: { symbol: string; date: string; dateMs: number; cells: string[] }[];
};

const TOP = 20;
const num = (s?: string) => {
    const n = parseFloat((s ?? "").replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : null;
};
const fmt = (n: number | null, suffix = "") => (n === null ? "—" : `${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}${suffix}`);

/** Alerts: the current date's 20 biggest falls, highest volume multiplier first, from the Intraday Breakdown screener (same data) */
export function IntradayBreakdownAlert() {
    const chart = useChartToggle();
    const { data, isLoading, isError } = useQuery<Data>({
        queryKey: ["intraday-breakdown"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/intraday-breakdown"));
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        },
        refetchInterval: 5 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const col = (name: string) => (data?.headers ?? []).findIndex((h) => h.trim().toUpperCase() === name.toUpperCase());
    const c = {
        time: col("Time"),
        close: col("Close"),
        down: col("Down_%_vs_PrevClose"),
        gap: col("Gap_%"),
        vol: col("Vol_Mult"),
        support: col("Support"),
        belowSup: col("Below_Sup_%"),
        openedBelow: col("Opened_Below_Sup"),
    };
    const current = data?.dates?.[0];
    const today = (data?.rows ?? []).filter((r) => r.dateMs === current?.dateMs);
    const cell = (r: { cells: string[] }, i: number) => (i >= 0 ? r.cells[i] ?? "" : "");
    // The 20 biggest falls vs the previous close (with a search: all of today's matches), highest volume multiplier first
    const search = useStockSearch();
    const top = [...today]
        .sort((a, b) => (num(cell(b, c.down)) ?? -Infinity) - (num(cell(a, c.down)) ?? -Infinity))
        .slice(0, search.q ? undefined : TOP)
        .filter((r) => search.match(r.symbol))
        .sort((a, b) => (num(cell(b, c.vol)) ?? -1) - (num(cell(a, c.vol)) ?? -1));

    return (
        <AlertSection
            id="intraday-breakdown"
            title="Intraday Breakdown"
            icon={TrendingDown}
            badge={current ? `${current.label} · top ${Math.min(TOP, today.length)} of ${today.length}` : undefined}
            summary="Biggest falls vs the previous close on the current date, highest volume multiplier first · refreshed every 5 min from 9:25 to 9:35 AM IST"
            actions={
                <Link to="/screeners/intraday-breakdown" className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-xs font-bold text-white/80 hover:bg-white/10 transition-colors">
                    View all
                </Link>
            }
        >
            {isLoading ? (
                <Loader2 className="w-6 h-6 text-primary animate-spin my-6" />
            ) : isError || !data ? (
                <p className="text-sm text-muted-foreground py-6">The breakdown list couldn't be loaded. Please try again later.</p>
            ) : today.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6">No breakdowns in the sheet right now.</p>
            ) : (
                <>
                {search.box}
                {top.length === 0 ? (
                    <NoMatch q={search.q} />
                ) : (
                <div className="overflow-auto max-h-[70vh] rounded-xl border border-white/10 bg-[#0f172a]/50">
                    <table className="w-full text-sm min-w-[900px]">
                        <thead className="sticky top-0 z-10 bg-[#0f172a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)] text-[11px] font-black text-white/60 uppercase tracking-widest">
                            <tr>
                                <th className="px-3 py-3 text-left">#</th>
                                <th className="px-3 py-3 text-left">Stock</th>
                                <th className="px-3 py-3 text-left">Time</th>
                                <th className="px-3 py-3 text-right">Close</th>
                                <th className="px-3 py-3 text-right">Down %</th>
                                <th className="px-3 py-3 text-right">Gap %</th>
                                <th className="px-3 py-3 text-right">Vol Mult</th>
                                <th className="px-3 py-3 text-right">Support</th>
                                <th className="px-3 py-3 text-right">Below Sup %</th>
                                <th className="px-3 py-3 text-center">Opened Below Sup</th>
                            </tr>
                        </thead>
                        <tbody>
                            {top.map((r, i) => {
                                const key = `${i}-${r.symbol}`;
                                const gap = num(cell(r, c.gap));
                                const openedBelow = cell(r, c.openedBelow).toUpperCase() === "YES";
                                return (
                                    <Fragment key={key}>
                                        <tr onClick={() => chart.toggle(key)} className="group cursor-pointer border-b border-white/5 hover:bg-white/[0.03] tabular-nums">
                                            <td className="px-3 py-2.5 text-white/50">{i + 1}</td>
                                            <td className="px-3 py-2.5 whitespace-nowrap">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-black text-white">{r.symbol}</span>
                                                    <ChartHint open={chart.open === key} />
                                                </div>
                                            </td>
                                            <td className="px-3 py-2.5 whitespace-nowrap text-white/70">{cell(r, c.time) || "—"}</td>
                                            <td className="px-3 py-2.5 text-right text-white/80">{fmt(num(cell(r, c.close)))}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-rose-400">{fmt(num(cell(r, c.down)), "%")}</td>
                                            <td className={`px-3 py-2.5 text-right ${gap === null ? "text-white/60" : gap < 0 ? "text-rose-400" : "text-emerald-400"}`}>{fmt(gap, "%")}</td>
                                            <td className="px-3 py-2.5 text-right font-bold text-primary/90">{fmt(num(cell(r, c.vol)), "x")}</td>
                                            <td className="px-3 py-2.5 text-right text-white/80">{fmt(num(cell(r, c.support)))}</td>
                                            <td className="px-3 py-2.5 text-right text-rose-300">{fmt(num(cell(r, c.belowSup)), "%")}</td>
                                            <td className={`px-3 py-2.5 text-center text-xs font-bold ${openedBelow ? "text-rose-400" : "text-white/50"}`}>{cell(r, c.openedBelow) || "—"}</td>
                                        </tr>
                                        {chart.open === key && <StockChartRow symbol={r.symbol} colSpan={10} />}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                )}
                </>
            )}
        </AlertSection>
    );
}
