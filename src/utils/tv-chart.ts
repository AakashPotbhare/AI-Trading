/**
 * TradingView Lightweight Charts wrapper
 * Mounts real candlestick charts using OHLCV data from Yahoo Finance.
 */

import { createChart, ColorType, CandlestickSeries, HistogramSeries } from 'lightweight-charts';
import type { OHLCCandle } from '@/services/candlestick-patterns';

export interface TVChartOptions {
  height?: number;
  showVolume?: boolean;
}

/**
 * Mount a candlestick chart into a DOM element.
 * Returns a cleanup function — call it before removing the container.
 */
export function mountTVChart(
  container: HTMLElement,
  candles: OHLCCandle[],
  options: TVChartOptions = {},
): () => void {
  const { height = 220 } = options;

  const chart = createChart(container, {
    width: container.clientWidth || 400,
    height,
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: 'rgba(240,242,245,0.5)',
      fontSize: 11,
    },
    grid: {
      vertLines: { color: 'rgba(255,255,255,0.04)' },
      horzLines: { color: 'rgba(255,255,255,0.04)' },
    },
    crosshair: {
      vertLine: { color: 'rgba(255,255,255,0.25)', labelBackgroundColor: '#1e2538' },
      horzLine: { color: 'rgba(255,255,255,0.25)', labelBackgroundColor: '#1e2538' },
    },
    rightPriceScale: {
      borderColor: 'rgba(255,255,255,0.07)',
      scaleMargins: { top: 0.08, bottom: options.showVolume ? 0.25 : 0.08 },
    },
    timeScale: {
      borderColor: 'rgba(255,255,255,0.07)',
      timeVisible: true,
      secondsVisible: false,
      fixLeftEdge: true,
      fixRightEdge: true,
    },
    handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true },
    handleScale: { mouseWheel: false, axisPressedMouseMove: true, pinch: true },
  });

  const candleSeries = chart.addSeries(CandlestickSeries, {
    upColor: '#31d0aa',
    downColor: '#ff6b7c',
    borderUpColor: '#31d0aa',
    borderDownColor: '#ff6b7c',
    wickUpColor: 'rgba(49,208,170,0.7)',
    wickDownColor: 'rgba(255,107,124,0.7)',
  });

  // Sort and deduplicate by timestamp
  const seen = new Set<number>();
  const data = candles
    .map(c => ({
      time: Math.floor(c.timestamp / 1000) as unknown as import('lightweight-charts').Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }))
    .sort((a, b) => (a.time as number) - (b.time as number))
    .filter(c => {
      const t = c.time as number;
      if (seen.has(t)) return false;
      seen.add(t);
      return true;
    });

  candleSeries.setData(data);

  if (options.showVolume) {
    const volSeries = chart.addSeries(HistogramSeries, {
      color: 'rgba(108,148,255,0.35)',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    const volData = candles
      .map(c => ({
        time: Math.floor(c.timestamp / 1000) as unknown as import('lightweight-charts').Time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(49,208,170,0.3)' : 'rgba(255,107,124,0.3)',
      }))
      .sort((a, b) => (a.time as number) - (b.time as number));
    volSeries.setData(volData);
  }

  chart.timeScale().fitContent();

  // Responsive resize
  const ro = new ResizeObserver(() => {
    const w = container.offsetWidth;
    if (w > 0) chart.applyOptions({ width: w });
  });
  ro.observe(container);

  return () => {
    ro.disconnect();
    chart.remove();
  };
}
