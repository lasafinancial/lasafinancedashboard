// ETF screener: every ETF in the Weekly-Backtest 'Observation' tab with its weekly OBV status,
// weekly/daily RSI and weekly EMA 9/20. Shares Accumulation Scan 2.0's once-a-day read.
import { getAccumulationData } from './accumulation-v2.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600');
  try {
    const data = await getAccumulationData();
    if (!data.complete) res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.status(200).json({
      asOf: data.asOf,
      period: data.period,
      refreshedAt: data.refreshedAt,
      complete: data.complete,
      etfs: data.etfs || [],
    });
  } catch (error) {
    console.error('[etf-obv] Read failed:', error.message);
    return res.status(500).json({ error: 'Failed to load ETFs', message: error.message });
  }
}
