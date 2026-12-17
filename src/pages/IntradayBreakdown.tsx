import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2, Search, TrendingDown } from "lucide-react";
import { ChartHint, StockChartRow, useChartToggle } from "@/components/alerts/StockChartRow";
import { getApiUrl } from "@/config/api";

type Row = { symbol: string; date: string; dateMs: number; cells: string[] };
type Data = {
    headers: string[];
    dateIndex: number;
    symbolIndex: number;
    dates: { dateMs: number; label: string; count: number }[];
    rows: Row[];
    checkedAt: string;
};

const isNum = (s: string) => /^[-+]?₹?\s*[\d,]*\.?\d+\s*%?$/.test(s.trim());
const isMove = (h: string) => /%|CHANGE|CHG|MOVE|GAP/i.test(h);

/** Stocks breaking down intraday, from the EOD workbook's breakdown tab: current date first, then the previous date */
export function IntradayBreakdown() {
    const chart = useChartToggle();
    const [search, setSearch] = useState("");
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

    const q = search.trim().toUpperCase();
    // Within each date, highest volume multiplier (Vol_Mult) first
    const volIdx = (data?.headers ?? []).findIndex((h) => h.trim().toUpperCase() === "VOL_MULT");
    const groups = useMemo(() => {
        const vol = (r: Row) => {
            const n = parseFloat((r.cells[volIdx] ?? "").replace(/[^0-9.-]/g, ""));
            return Number.isFinite(n) ? n : -1;
        };
        return (data?.dates ?? []).map((d, i) => ({
            ...d,
            current: i === 0,
            rows: (data?.rows ?? [])
                .filter((r) => r.dateMs === d.dateMs && (!q || r.symbol.includes(q)))
                .sort((x, y) => (volIdx < 0 ? 0 : vol(y) - vol(x))),
        }));
    }, [data, q, volIdx]);
    // Date is already in each group's heading
    const cols = (data?.headers ?? []).map((h, i) => ({ h, i })).filter((c) => c.i !== data?.dateIndex);
    const colSpan = cols.length + (data && data.symbolIndex < 0 ? 1 : 0);

    return (
        <div className="min-h-screen bg-[#020617] text-foreground selection:bg-primary/30 font-sans">
            <div className="relative container mx-auto px-4 py-8">
                <div className="mb-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight text-white mb-2 flex items-center gap-3">
                            <TrendingDown className="w-7 h-7 text-rose-400" />
                            Intraday Breakdown
                        </h1>
                        <p className="text-[15px] text-muted-foreground">
                            Stocks breaking down during the session · current date on top, then the previous date · refreshed every 5 min from 9:25 to 9:35 AM IST
                        </p>
                    </div>
                    <div className="relative w-full sm:w-64">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search stock"
                            className="w-full pl-9 pr-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white placeholder:text-muted-foreground outline-none focus:border-primary/50"
                        />
                    </div>
                </div>

                {isLoading ? (
                    <div className="flex justify-center py-20">
                        <Loader2 className="h-10 w-10 text-primary animate-spin" />
                    </div>
                ) : isError || !data ? (
                    <p className="text-sm text-muted-foreground py-10">The breakdown list couldn't be loaded. Please try again later.</p>
                ) : data.rows.length === 0 ? (
                    <div className="text-center py-20 bg-white/[0.02] border border-dashed border-white/10 rounded-2xl">
                        <AlertCircle className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                        <h3 className="text-lg font-semibold mb-1">No breakdowns in the sheet</h3>
                        <p className="text-sm text-muted-foreground">Check back during market hours.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0f172a]/50">
                        <table className="w-full text-sm">
                            <thead className="text-[11px] font-black text-white/60 uppercase tracking-widest">
                                <tr className="border-b border-white/10">
                                    {data.symbolIndex < 0 && <th className="px-3 py-3 text-left">Stock</th>}
                                    {cols.map((c) => (
                                        <th key={c.i} className="px-3 py-3 text-left whitespace-nowrap">
                                            {c.h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {groups.map((g) => (
                                    <Fragment key={g.dateMs}>
                                        <tr className="border-b border-white/10 bg-white/[0.04]">
                                            <td colSpan={colSpan} className="px-3 py-2 text-xs font-black uppercase tracking-widest">
                                                <span className={g.current ? "text-rose-300" : "text-white/60"}>
                                                    {g.current ? "Current date" : "Previous date"} · {g.label}
                                                </span>
                                                <span className="ml-2 text-white/40">{g.rows.length}{q ? ` of ${g.count}` : ""} stocks</span>
                                            </td>
                                        </tr>
                                        {g.rows.length === 0 && (
                                            <tr className="border-b border-white/5">
                                                <td colSpan={colSpan} className="px-3 py-3 text-xs text-muted-foreground">No matching stocks.</td>
                                            </tr>
                                        )}
                                        {g.rows.map((r, n) => {
                                            const key = `${g.dateMs}-${n}-${r.symbol}`;
                                            return (
                                                <Fragment key={key}>
                                                    <tr
                                                        onClick={() => chart.toggle(key)}
                                                        className={`group cursor-pointer border-b border-white/5 hover:bg-white/[0.03] tabular-nums ${g.current ? "" : "opacity-80"}`}
                                                    >
                                                        {data.symbolIndex < 0 && (
                                                            <td className="px-3 py-2 whitespace-nowrap font-black text-white">{r.symbol}</td>
                                                        )}
                                                        {cols.map((c) => {
                                                            const v = r.cells[c.i] ?? "";
                                                            if (c.i === data.symbolIndex)
                                                                return (
                                                                    <td key={c.i} className="px-3 py-2 whitespace-nowrap">
                                                                        <div className="flex items-center gap-2">
                                                                            <span className="font-black text-white">{r.symbol}</span>
                                                                            <ChartHint open={chart.open === key} />
                                                                        </div>
                                                                    </td>
                                                                );
                                                            const neg = isNum(v) && v.trim().startsWith("-");
                                                            // "Down" / "Below" columns hold the size of the fall as a positive number: always red
                                                            const fall = /DOWN|BELOW/i.test(c.h);
                                                            const color = isMove(c.h) && isNum(v) ? (fall || neg ? "text-rose-400 font-bold" : "text-emerald-400 font-bold") : "text-white/80";
                                                            return (
                                                                <td key={c.i} className={`px-3 py-2 ${v.length > 40 ? "min-w-[280px] text-xs leading-relaxed" : "whitespace-nowrap"} ${color}`}>
                                                                    {v || "—"}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                    {chart.open === key && <StockChartRow symbol={r.symbol} colSpan={colSpan} />}
                                                </Fragment>
                                            );
                                        })}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                {data?.checkedAt && (
                    <p className="mt-3 text-[11px] text-muted-foreground">
                        Last read from the sheet {new Date(data.checkedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                )}
            </div>
        </div>
    );
}

export default IntradayBreakdown;
