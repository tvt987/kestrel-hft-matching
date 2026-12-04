import React from "react";
import type { PriceLevelSummary } from "../engine/matchingEngine";

interface DepthChartSvgProps {
  bids: PriceLevelSummary[];
  asks: PriceLevelSummary[];
  midPrice: number | null;
  spreadBps: number | null;
}

export const DepthChartSvg: React.FC<DepthChartSvgProps> = ({ bids, asks, midPrice, spreadBps }) => {
  const width = 560;
  const height = 210;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const bidLevels = [...bids].slice(0, 8);
  const askLevels = [...asks].slice(0, 8);

  const bidPoints: Array<{ price: number; cum: number }> = [];
  let bidCum = 0;
  for (const lvl of bidLevels) {
    bidCum += lvl.visibleQty;
    bidPoints.push({ price: lvl.price, cum: bidCum });
  }
  bidPoints.reverse(); // Low price -> best bid

  const askPoints: Array<{ price: number; cum: number }> = [];
  let askCum = 0;
  for (const lvl of askLevels) {
    askCum += lvl.visibleQty;
    askPoints.push({ price: lvl.price, cum: askCum });
  }

  const allPrices = [...bidPoints.map((p) => p.price), ...askPoints.map((p) => p.price)];
  const minPx = allPrices.length > 0 ? Math.min(...allPrices) - 0.02 : 184.7;
  const maxPx = allPrices.length > 0 ? Math.max(...allPrices) + 0.02 : 185.3;
  const pxSpan = Math.max(0.05, maxPx - minPx);
  const maxCum = Math.max(100, bidCum, askCum) * 1.12;

  const toX = (px: number) => padL + ((px - minPx) / pxSpan) * plotW;
  const toY = (cum: number) => padT + plotH - (cum / maxCum) * plotH;

  const buildStepPath = (pts: Array<{ price: number; cum: number }>, closeToBottom: boolean): string => {
    if (pts.length === 0) return "";
    let d = `M ${toX(pts[0].price).toFixed(1)} ${toY(pts[0].cum).toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${toX(pts[i].price).toFixed(1)} ${toY(pts[i - 1].cum).toFixed(1)}`;
      d += ` L ${toX(pts[i].price).toFixed(1)} ${toY(pts[i].cum).toFixed(1)}`;
    }
    if (closeToBottom) {
      const baseY = (padT + plotH).toFixed(1);
      d += ` L ${toX(pts[pts.length - 1].price).toFixed(1)} ${baseY} L ${toX(pts[0].price).toFixed(1)} ${baseY} Z`;
    }
    return d;
  };

  const bidArea = buildStepPath(bidPoints, true);
  const bidStroke = buildStepPath(bidPoints, false);
  const askArea = buildStepPath(askPoints, true);
  const askStroke = buildStepPath(askPoints, false);

  const midX = midPrice !== null ? toX(midPrice) : padL + plotW / 2;
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const xTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="chart-svg"
      role="img"
      aria-label="Cumulative L3 orderbook depth chart"
    >
      <defs>
        <linearGradient id="kestrelBidGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#10B981" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#10B981" stopOpacity="0.03" />
        </linearGradient>
        <linearGradient id="kestrelAskGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F43F5E" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#F43F5E" stopOpacity="0.03" />
        </linearGradient>
      </defs>

      {yTicks.map((ratio) => {
        const y = padT + plotH - ratio * plotH;
        const val = Math.round(ratio * maxCum);
        return (
          <g key={ratio}>
            <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
            <text x={padL - 8} y={y + 3} textAnchor="end" fill="#64748B" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {val}
            </text>
          </g>
        );
      })}

      {xTicks.map((ratio) => {
        const x = padL + ratio * plotW;
        const px = minPx + ratio * pxSpan;
        return (
          <text key={ratio} x={x} y={height - 10} textAnchor="middle" fill="#64748B" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            ${px.toFixed(2)}
          </text>
        );
      })}

      {bidArea && <path d={bidArea} fill="url(#kestrelBidGrad)" />}
      {bidStroke && <path d={bidStroke} fill="none" stroke="#10B981" strokeWidth="2.2" />}

      {askArea && <path d={askArea} fill="url(#kestrelAskGrad)" />}
      {askStroke && <path d={askStroke} fill="none" stroke="#F43F5E" strokeWidth="2.2" />}

      <line
        x1={midX}
        y1={padT}
        x2={midX}
        y2={padT + plotH}
        stroke="#06B6D4"
        strokeWidth="1.2"
        strokeDasharray="3 3"
      />
      <rect x={Math.min(width - 132, Math.max(padL + 4, midX - 58))} y={4} width="116" height="17" rx="3" fill="#0B111B" stroke="rgba(6,182,212,0.5)" />
      <text
        x={Math.min(width - 74, Math.max(padL + 62, midX))}
        y={15.5}
        textAnchor="middle"
        fill="#06B6D4"
        fontSize="9.5"
        fontFamily="JetBrains Mono, monospace"
      >
        MID {midPrice ? `$${midPrice.toFixed(2)}` : "--"} | {spreadBps !== null ? `${spreadBps.toFixed(1)}bp` : "--"}
      </text>
    </svg>
  );
};
