import { useState } from "react";
import { ChevronDown, LineChart } from "lucide-react";
import { Link } from "react-router-dom";
import StockPriceChartLW from "@/components/charts/StockPriceChartLW";
import { useLiveData } from "@/hooks/useLiveData";

/** One open chart per table: clicking a row opens its chart, clicking again (or another row) closes it */
export function useChartToggle() {
    const [open, setOpen] = useState<string | null>(null);
    return { open, toggle: (key: string) => setOpen((o) => (o === key ? null : key)) };
}

/** Small icon after the stock name showing the row can open a chart */
export function ChartHint({ open }: { open: boolean }) {
    return (
        <span
            className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-bold border transition-colors ${
                open ? "border-primary/50 bg-primary/15 text-primary" : "border-white/10 text-white/40 group-hover:text-primary group-hover:border-primary/40"
            }`}
            title={open ? "Hide chart" : "Show chart"}
        >
            <LineChart className="w-3 h-3" />
            <ChevronDown className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
    );
}

const clean = (s: string) => s.toUpperCase().replace(/\.NS$/, "").replace(/[^A-Z0-9]/g, "");

/** Full-width table row with the Stocks page chart (price, support, resistance, model, pattern, balance) */
export function StockChartRow({ symbol, colSpan }: { symbol: string; colSpan: number }) {
    const { stockData, isLoading } = useLiveData();
    const key = clean(symbol);
    const stock = (stockData || []).find((s: any) => clean(String(s.symbol || "")) === key);

    return (
        <tr className="border-b border-white/10 bg-[#0b101e]/80">
            <td colSpan={colSpan} className="p-3 sm:p-4">
                {stock?.history?.length ? (
                    <>
                        <StockPriceChartLW data={stock.history} symbol={stock.symbol} />
                        <div className="mt-2 text-right">
                            <Link
                                to={`/stocks?symbol=${encodeURIComponent(stock.symbol)}`}
                                className="text-xs font-bold text-primary hover:underline"
                                onClick={(e) => e.stopPropagation()}
                            >
                                Open full analysis in Stocks →
                            </Link>
                        </div>
                    </>
                ) : (
                    <p className="text-sm text-muted-foreground py-4 text-center">
                        {isLoading ? "Loading chart…" : `No chart data for ${symbol} in the Stocks section.`}
                    </p>
                )}
            </td>
        </tr>
    );
}
