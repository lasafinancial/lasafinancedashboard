import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, BellRing, Loader2, RefreshCw } from "lucide-react";
import { getApiUrl } from "@/config/api";

type Alert = {
    id: string;
    dateKey: string;
    symbol: string;
    name: string | null;
    price: number;
    priceSource: "current" | "eod";
    eodDate: string | null;
    ema9: number | null;
    ema20: number | null;
    nearEma: string;
    distance9Pct: number | null;
    distance20Pct: number | null;
    weekEnding: string | null;
    createdAt: string | null;
};

const fmt = (n: number | null | undefined) =>
    n === null || n === undefined || isNaN(n)
        ? "—"
        : new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const pct = (n: number | null) => (n === null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`);

const when = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        })
        : "—";

/** Admin-only: F&O stocks from Accumulation Scan 2.0 trading near their weekly EMA 9 / EMA 20. */
export function AlertsScreener() {
    const { data, isLoading, isError } = useQuery<{ alerts: Alert[]; nearEmaPct: number; error?: string }>({
        queryKey: ["accumulation-alerts"],
        queryFn: async () => {
            const res = await fetch(getApiUrl("/api/accumulation-alerts"));
            const body = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
            return body;
        },
        staleTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
    });

    const alerts = data?.alerts ?? [];
    const queryClient = useQueryClient();
    const [checking, setChecking] = useState(false);
    // Runs the check now, any day (the server allows it at most every 10 minutes)
    const checkNow = async () => {
        setChecking(true);
        try {
            const res = await fetch(getApiUrl("/api/accumulation-alerts?run=1"));
            if (res.ok) queryClient.setQueryData(["accumulation-alerts"], await res.json());
        } finally {
            setChecking(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#020617] text-foreground selection:bg-primary/30 font-sans">
            <div className="relative container mx-auto px-4 py-8">
                <div className="mb-6">
                    <h1 className="text-3xl font-bold tracking-tight text-white mb-2 flex items-center gap-3">
                        <BellRing className="w-7 h-7 text-rose-400" />
                        Alerts
                    </h1>
                    <p className="text-[15px] text-muted-foreground mb-1">
                        F&amp;O stocks from Accumulation Scan 2.0 whose current price is within {data?.nearEmaPct ?? 2}% of the
                        weekly EMA 9 or EMA 20.
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-[13px] text-muted-foreground/60">
                            Checked once per trading day after the close (3:45 PM IST). Newest first.
                        </p>
                        <button
                            onClick={checkNow}
                            disabled={checking || isError}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-xs font-bold text-white/80 hover:bg-white/10 disabled:opacity-50 transition-colors"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
                            {checking ? "Checking…" : "Check now"}
                        </button>
                    </div>
                </div>

                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-24 gap-4 bg-[#0f172a]/50 border border-white/5 rounded-xl">
                        <Loader2 className="w-8 h-8 text-primary animate-spin" />
                    </div>
                ) : isError ? (
                    <div className="flex flex-col items-center justify-center py-24 text-center bg-[#0f172a]/50 border border-white/5 rounded-xl">
                        <AlertCircle className="w-12 h-12 text-muted-foreground/30 mb-3" />
                        <h3 className="text-sm font-black text-white mb-1 uppercase tracking-widest">Alerts unavailable</h3>
                        <p className="text-xs text-muted-foreground max-w-md">Alerts couldn't be loaded. Please try again later.</p>
                    </div>
                ) : alerts.length === 0 ? (
                    <div className="py-20 text-center bg-[#0f172a]/50 border border-white/5 rounded-xl text-sm text-muted-foreground">
                        No alerts yet. Use "Check now", or the next check runs after 3:45 PM IST on a trading day.
                    </div>
                ) : (
                    <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0f172a]/50">
                        <table className="w-full text-sm min-w-[860px]">
                            <thead className="text-[11px] font-black text-white/60 uppercase tracking-widest">
                                <tr className="border-b border-white/10">
                                    <th className="px-3 py-3 text-left">Date &amp; Time (IST)</th>
                                    <th className="px-3 py-3 text-left">Stock</th>
                                    <th className="px-3 py-3 text-left">Near</th>
                                    <th className="px-3 py-3 text-right">Price</th>
                                    <th className="px-3 py-3 text-right">EMA 9 (W)</th>
                                    <th className="px-3 py-3 text-right">EMA 20 (W)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {alerts.map((a) => (
                                    <tr key={a.id} className="border-b border-white/5 hover:bg-white/[0.03]">
                                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-white/80">{when(a.createdAt)}</td>
                                        <td className="px-3 py-2.5">
                                            <div className="flex items-center gap-2">
                                                <span className="font-black text-white">{a.symbol}</span>
                                                <span className="px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 text-[10px] font-bold tracking-wider">F&amp;O</span>
                                            </div>
                                            {a.name && <p className="text-[11px] text-muted-foreground">{a.name}</p>}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <span className="text-xs font-bold text-amber-300">{a.nearEma}</span>
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            <span className="font-bold text-white">₹{fmt(a.price)}</span>
                                            <p className="text-[10px] text-muted-foreground">
                                                {a.priceSource === "current" ? "Day's close" : `EOD close${a.eodDate ? ` · ${a.eodDate}` : ""}`}
                                            </p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            ₹{fmt(a.ema9)}
                                            <p className={`text-[10px] ${a.nearEma.includes("EMA 9") ? "text-amber-300 font-bold" : "text-muted-foreground"}`}>{pct(a.distance9Pct)}</p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">
                                            ₹{fmt(a.ema20)}
                                            <p className={`text-[10px] ${a.nearEma.includes("EMA 20") ? "text-amber-300 font-bold" : "text-muted-foreground"}`}>{pct(a.distance20Pct)}</p>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <p className="mt-8 pt-6 border-t border-white/5 text-[11px] text-muted-foreground/60 leading-relaxed max-w-5xl">
                    Alerts are generated algorithmically for internal review and are not a recommendation to buy, sell or hold any security.
                </p>
            </div>
        </div>
    );
}

export default AlertsScreener;
