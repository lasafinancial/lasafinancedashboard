import { useState } from "react";
import { Search, X } from "lucide-react";

/** A stock search box for an Alerts section. `match(...texts)` is true when the search is empty or any
 *  text (symbol, name) contains it, case ignored. */
export function useStockSearch() {
    const [value, setValue] = useState("");
    const q = value.trim().toUpperCase();
    const match = (...texts: (string | null | undefined)[]) => !q || texts.some((t) => (t ?? "").toUpperCase().includes(q));

    const box = (
        <div className="relative w-full sm:w-64 mb-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/40 pointer-events-none" />
            <input
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Search stock..."
                aria-label="Search stock"
                className="w-full pl-9 pr-8 py-2 rounded-lg border border-white/10 bg-white/[0.03] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-primary/50"
            />
            {value && (
                <button type="button" onClick={() => setValue("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/40 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                </button>
            )}
        </div>
    );

    return { q, match, box };
}

export function NoMatch({ q }: { q: string }) {
    return <p className="text-sm text-muted-foreground py-6">No stock matches "{q}".</p>;
}
