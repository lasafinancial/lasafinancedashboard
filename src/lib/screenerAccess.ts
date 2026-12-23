// Screeners that require a paid plan. Shared by the Screeners page and the navbar dropdown
// so both show the same Paid / Free badge.
export const PAID_SCREENER_PATHS = new Set<string>([
  "/screeners/recommendations",
  "/screeners/weekly-recommendations",
  "/screeners/accumulation-v2", // Elite only
  "/screeners/etf-obv",         // Elite only
]);

export const isPaidScreener = (path: string) => PAID_SCREENER_PATHS.has(path);

// Screeners only users with the 'admin' tier can see: hidden from menus and lists for everyone
// else, and their routes send other users back to /screeners.
export const ADMIN_SCREENER_PATHS = new Set<string>([
  "/screeners/breakout-v1",        // Breakout Board v1
  "/screeners/nifty-analysis",     // Optics
  "/screeners/intraday-reversal",  // Intraday Reversal
  "/screeners/intraday-breakout",  // Intraday Volume Breakout
  "/screeners/intraday-breakdown", // Intraday Breakdown
  "/screeners/near-resistance",    // Breakout
  "/screeners/support-reversal",   // Reversal
  "/screeners/reaction-zone",      // Reaction Zone
  "/screeners/alerts",             // Alerts (F&O accumulation stocks near weekly EMAs)
  "/screeners/weekly-screener",    // Weekly Screener
]);

export const isAdminScreener = (path: string) => ADMIN_SCREENER_PATHS.has(path);
