/**
 * Utility to determine if the Indian Stock Market (NSE/BSE) is currently open.
 * Market Hours: Monday - Friday, 09:15 AM to 03:30 PM IST.
 */
export function isMarketOpen(): boolean {
  const now = new Date();
  
  // Convert standard JS Date to IST (Asia/Kolkata)
  // This works consistently across local developer machines and cloud servers (Vercel)
  const istDateString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istDate = new Date(istDateString);
  
  const day = istDate.getDay(); // 0 (Sun) to 6 (Sat)
  const hours = istDate.getHours();
  const minutes = istDate.getMinutes();
  const timeInMinutes = hours * 60 + minutes;

  const marketStart = 9 * 60 + 15; // 09:15 AM
  const marketEnd = 15 * 60 + 30;   // 03:30 PM

  // Check if it's a weekday (Monday=1, Friday=5)
  const isWeekday = day >= 1 && day <= 5;
  
  // Check if current time is within market hours
  const isWithinHours = timeInMinutes >= marketStart && timeInMinutes <= marketEnd;

  return isWeekday && isWithinHours;
}

/**
 * Helper to get the current time in IST formatted for logging
 */
export function getISTLogTime(): string {
  return new Date().toLocaleString("en-US", { 
    timeZone: "Asia/Kolkata",
    hour: '2-digit', 
    minute: '2-digit', 
    second: '2-digit',
    hour12: false 
  }) + " IST";
}

/**
 * 9:15 AM - 3:45 PM IST on a weekday: live prices (Top Gainers/Losers etc.) are refreshed every 15 minutes.
 */
export function isPriceWindow(): boolean {
  const istDate = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const day = istDate.getDay();
  const t = istDate.getHours() * 60 + istDate.getMinutes();
  return day >= 1 && day <= 5 && t >= 9 * 60 + 15 && t <= 15 * 60 + 45;
}

/**
 * 9:25-9:40 AM IST on a weekday: the 9:25 breakout and the breakdown sheets are read every 5 minutes.
 */
export function isOpeningWindow(): boolean {
  const istDate = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const day = istDate.getDay();
  const t = istDate.getHours() * 60 + istDate.getMinutes();
  return day >= 1 && day <= 5 && t >= 9 * 60 + 25 && t < 9 * 60 + 40;
}

/**
 * Check if current time is within the EOD refresh window (22:30 - 23:30 IST on weekdays)
 * Used specifically for once-a-day OBV Accumulation Scan updates.
 */
export function isEODWindow(): boolean {
  const now = new Date();
  const istDateString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istDate = new Date(istDateString);
  const day = istDate.getDay();
  const timeInMinutes = istDate.getHours() * 60 + istDate.getMinutes();
  const isWeekday = day >= 1 && day <= 5;
  return isWeekday && timeInMinutes >= (22 * 60 + 30) && timeInMinutes <= (23 * 60 + 30);
}

/**
 * Returns date string 'YYYY-MM-DD' in IST for date-locking daily updates
 */
export function getISTDateKey(): string {
  const now = new Date();
  const istDateString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istDate = new Date(istDateString);
  return `${istDate.getFullYear()}-${istDate.getMonth() + 1}-${istDate.getDate()}`;
}
