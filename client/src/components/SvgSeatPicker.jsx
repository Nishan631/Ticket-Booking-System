import React, { useMemo } from 'react';
import { Shield, Sparkles, Check, Clock, XCircle } from 'lucide-react';

/**
 * Interactive SVG Seat Map
 * Props:
 * - layoutConfig: { rows: number, cols: number, tiers: Array }
 * - seats: Array of seat objects { _id, seatNumber, row, col, tier, price, status, heldBy }
 * - selectedSeats: Array of seat objects chosen by current user
 * - onSeatClick: (seat) => void
 * - currentUserId: string
 */
export default function SvgSeatPicker({
  layoutConfig = { rows: 6, cols: 10 },
  seats = [],
  selectedSeats = [],
  onSeatClick,
  currentUserId
}) {
  const { rows = 6, cols = 10 } = layoutConfig;

  // Visual layout constants
  const SEAT_SIZE = 34;
  const SEAT_RADIUS = 6;
  const GAP = 12;
  const AISLE_GAP = 28;
  const STAGE_HEIGHT = 50;
  const PADDING = 40;

  // Middle aisle separation
  const middleCol = Math.floor(cols / 2);

  // Compute map dimensions
  const totalWidth = PADDING * 2 + cols * (SEAT_SIZE + GAP) + AISLE_GAP;
  const totalHeight = PADDING * 2 + STAGE_HEIGHT + rows * (SEAT_SIZE + GAP);

  // Fast lookup by seatNumber
  const seatMap = useMemo(() => {
    const map = new Map();
    seats.forEach((seat) => {
      map.set(seat.seatNumber, seat);
    });
    return map;
  }, [seats]);

  const selectedSeatIds = useMemo(() => {
    return new Set(selectedSeats.map((s) => s._id));
  }, [selectedSeats]);

  // Determine appearance based on real-time state
  const getSeatColor = (seat) => {
    if (!seat) return '#334155';

    // Is selected by current user in active session
    if (selectedSeatIds.has(seat._id)) {
      return '#10b981'; // Emerald Green (Selected)
    }

    if (seat.status === 'booked') {
      return '#ef4444'; // Red (Sold out)
    }

    if (seat.status === 'held') {
      // If held by current user vs someone else
      if (currentUserId && seat.heldBy === currentUserId) {
        return '#06b6d4'; // Cyan (Held by you)
      }
      return '#f59e0b'; // Amber / Orange (Locked by someone else)
    }

    // Available tiers
    if (seat.tier?.toLowerCase().includes('vip')) return '#eab308'; // Gold
    if (seat.tier?.toLowerCase().includes('premium')) return '#a855f7'; // Purple
    return '#3b82f6'; // Blue Standard
  };

  const getSeatStatusLabel = (seat) => {
    if (!seat) return 'Unavailable';
    if (selectedSeatIds.has(seat._id)) return 'Selected by you';
    if (seat.status === 'booked') return 'Booked (Unavailable)';
    if (seat.status === 'held') {
      return seat.heldBy === currentUserId ? 'Held by you (Reserved)' : 'Currently locked by another user';
    }
    return `${seat.tier} - ₹${seat.price}`;
  };

  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  return (
    <div className="w-full bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-2xl flex flex-col items-center select-none overflow-x-auto">
      {/* Legend */}
      <div className="w-full max-w-2xl flex flex-wrap items-center justify-center gap-4 text-xs font-medium mb-6 py-2.5 px-4 bg-slate-800/60 rounded-xl border border-slate-700/50">
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-blue-500 shadow-sm" />
          <span className="text-slate-300">Standard</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-purple-500 shadow-sm" />
          <span className="text-slate-300">Premium</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-amber-500 shadow-sm" />
          <span className="text-slate-300">VIP</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-emerald-500 shadow-sm animate-pulse" />
          <span className="text-slate-300">Selected</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-amber-600/70 border border-amber-500/50" />
          <span className="text-slate-300">Held (10m Lock)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-rose-600/70 opacity-60" />
          <span className="text-slate-300">Booked</span>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative overflow-auto max-w-full flex justify-center">
        <svg
          viewBox={`0 0 ${totalWidth} ${totalHeight}`}
          className="max-h-[600px] w-auto drop-shadow-md"
        >
          <defs>
            {/* Screen / Stage curve gradient */}
            <linearGradient id="stageGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.2" />
              <stop offset="50%" stopColor="#a855f7" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#6366f1" stopOpacity="0.2" />
            </linearGradient>

            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#6366f1" floodOpacity="0.3" />
            </filter>
          </defs>

          {/* STAGE / SCREEN */}
          <g>
            <path
              d={`M ${PADDING + 30} ${PADDING + 15} Q ${totalWidth / 2} ${PADDING - 15} ${
                totalWidth - PADDING - 30
              } ${PADDING + 15}`}
              fill="none"
              stroke="url(#stageGrad)"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <text
              x={totalWidth / 2}
              y={PADDING + 32}
              textAnchor="middle"
              className="text-[11px] font-semibold tracking-widest fill-indigo-300 uppercase"
            >
              STAGE / SCREEN AREA
            </text>
          </g>

          {/* GRID OF SEATS */}
          {Array.from({ length: rows }).map((_, r) => {
            const rowChar = alphabet[r] || `R${r + 1}`;
            const y = PADDING + STAGE_HEIGHT + r * (SEAT_SIZE + GAP);

            return (
              <g key={`row-${rowChar}`}>
                {/* Left Row Indicator */}
                <text
                  x={PADDING - 15}
                  y={y + SEAT_SIZE / 2 + 4}
                  textAnchor="middle"
                  className="text-[12px] font-bold fill-slate-500 select-none"
                >
                  {rowChar}
                </text>

                {/* Right Row Indicator */}
                <text
                  x={totalWidth - PADDING + 15}
                  y={y + SEAT_SIZE / 2 + 4}
                  textAnchor="middle"
                  className="text-[12px] font-bold fill-slate-500 select-none"
                >
                  {rowChar}
                </text>

                {/* Seats in this row */}
                {Array.from({ length: cols }).map((_, c) => {
                  const colNum = c + 1;
                  const seatNumber = `${rowChar}${colNum}`;
                  const seat = seatMap.get(seatNumber);

                  // Calculate X with center aisle spacing
                  let x = PADDING + c * (SEAT_SIZE + GAP);
                  if (c >= middleCol) {
                    x += AISLE_GAP;
                  }

                  const isSelected = seat && selectedSeatIds.has(seat._id);
                  const isBooked = seat?.status === 'booked';
                  const isHeld = seat?.status === 'held';
                  const isClickable = !isBooked && !isHeld;
                  const seatColor = getSeatColor(seat);

                  return (
                    <g
                      key={seatNumber}
                      onClick={() => isClickable && onSeatClick && onSeatClick(seat)}
                      className={`transition-all duration-150 ${
                        isClickable
                          ? 'cursor-pointer hover:opacity-80 hover:scale-105'
                          : 'cursor-not-allowed opacity-60'
                      }`}
                      style={{ transformOrigin: `${x + SEAT_SIZE / 2}px ${y + SEAT_SIZE / 2}px` }}
                    >
                      <title>{getSeatStatusLabel(seat)}</title>

                      {/* Seat Base rectangle */}
                      <rect
                        x={x}
                        y={y}
                        width={SEAT_SIZE}
                        height={SEAT_SIZE}
                        rx={SEAT_RADIUS}
                        fill={seatColor}
                        stroke={isSelected ? '#ffffff' : '#1e293b'}
                        strokeWidth={isSelected ? '2' : '1'}
                        filter={isSelected ? 'url(#glow)' : undefined}
                      />

                      {/* Headrest / Cushion Accent */}
                      <rect
                        x={x + 5}
                        y={y + 4}
                        width={SEAT_SIZE - 10}
                        height={7}
                        rx={2}
                        fill="#ffffff"
                        opacity={isSelected ? 0.35 : 0.15}
                      />

                      {/* Seat Number Text */}
                      <text
                        x={x + SEAT_SIZE / 2}
                        y={y + SEAT_SIZE / 2 + 7}
                        textAnchor="middle"
                        className="text-[10px] font-bold fill-white pointer-events-none drop-shadow-sm select-none"
                      >
                        {colNum}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Real-time sync guarantee badge */}
      <div className="mt-6 flex items-center gap-2 text-xs text-slate-400">
        <Shield className="w-4 h-4 text-emerald-400" />
        <span>Synchronized with Redis state store & atomic MongoDB updates</span>
      </div>
    </div>
  );
}
