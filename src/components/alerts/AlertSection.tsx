import { useState } from "react";
import { ChevronDown } from "lucide-react";

interface AlertSectionProps {
    /** Stable id: anchors the card and remembers whether it was collapsed */
    id: string;
    title: string;
    icon?: React.ElementType;
    /** Small pill after the title, e.g. a count or the current signal */
    badge?: React.ReactNode;
    /** One line under the title (source, refresh time) */
    summary?: React.ReactNode;
    /** Controls shown in the header that don't toggle the card, e.g. a "Check now" button */
    actions?: React.ReactNode;
    defaultOpen?: boolean;
    children: React.ReactNode;
}

const storageKey = (id: string) => `alerts.section.${id}.open`;

function readOpen(id: string, fallback: boolean) {
    try {
        const v = localStorage.getItem(storageKey(id));
        return v === null ? fallback : v === "1";
    } catch {
        return fallback;
    }
}

/** A collapsible card for one section of the admin Alerts page. */
export function AlertSection({ id, title, icon: Icon, badge, summary, actions, defaultOpen = true, children }: AlertSectionProps) {
    const [open, setOpen] = useState(() => readOpen(id, defaultOpen));
    const toggle = () => {
        setOpen((o) => {
            try {
                localStorage.setItem(storageKey(id), o ? "0" : "1");
            } catch {
                // Storage unavailable: the card just won't remember its state
            }
            return !o;
        });
    };

    return (
        <section id={id} className="scroll-mt-24 rounded-2xl border border-white/10 bg-[#0b1222]/80 overflow-hidden">
            <div className="flex items-center gap-3 px-4 sm:px-5 py-3.5">
                <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    aria-controls={`${id}-body`}
                    className="flex flex-1 min-w-0 items-center gap-3 text-left group"
                >
                    {Icon && (
                        <span className="h-9 w-9 shrink-0 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center">
                            <Icon className="w-4 h-4 text-primary" />
                        </span>
                    )}
                    <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                            <span className="text-base font-bold tracking-tight text-white group-hover:text-primary transition-colors">{title}</span>
                            {badge !== undefined && badge !== null && (
                                <span className="px-2 py-0.5 rounded-full border border-white/10 bg-white/5 text-[11px] font-bold text-white/80">{badge}</span>
                            )}
                        </span>
                        {summary && <span className="block text-[12px] text-muted-foreground/70 truncate">{summary}</span>}
                    </span>
                    <ChevronDown className={`w-5 h-5 shrink-0 text-white/50 transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                {actions && <div className="shrink-0">{actions}</div>}
            </div>
            {open && (
                <div id={`${id}-body`} className="px-4 sm:px-5 pb-5 pt-1 border-t border-white/5">
                    {children}
                </div>
            )}
        </section>
    );
}
