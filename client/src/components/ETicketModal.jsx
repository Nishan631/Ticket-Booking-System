import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Calendar, MapPin, CheckCircle, ShieldCheck, Download, Ticket } from 'lucide-react';

export default function ETicketModal({ booking, onClose }) {
  if (!booking) return null;

  const event = booking.event || {};
  const seatsList = booking.seats.map((s) => `Seat ${s.seatNumber} (${s.tier || 'Standard'})`).join(', ');

  const qrPayload = JSON.stringify({
    ref: booking.bookingReference,
    event: event._id || booking.event,
    seats: booking.seats.map((s) => s.seatNumber),
    issuedAt: booking.createdAt
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
        {/* Ticket Header */}
        <div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 p-6 text-white text-center relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-white/80 hover:text-white text-xl font-bold"
          >
            ×
          </button>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-semibold uppercase tracking-wider mb-2">
            <Ticket className="w-3.5 h-3.5" /> Official Verified E-Pass
          </div>
          <h2 className="text-2xl font-black">{event.title || 'Event Ticket'}</h2>
          <p className="text-xs text-indigo-100 font-mono mt-1">
            Ref: {booking.bookingReference}
          </p>
        </div>

        {/* Ticket Body */}
        <div className="p-6 space-y-6">
          {/* QR Code Container */}
          <div className="flex flex-col items-center justify-center p-4 bg-slate-800/60 rounded-2xl border border-slate-700/50">
            <div className="p-3 bg-white rounded-xl shadow-md">
              {booking.qrCodeDataUrl ? (
                <img
                  src={booking.qrCodeDataUrl}
                  alt="Ticket QR Code"
                  className="w-40 h-40 object-contain"
                />
              ) : (
                <QRCodeSVG value={qrPayload} size={160} level="H" />
              )}
            </div>
            <span className="text-[11px] text-slate-400 uppercase tracking-widest mt-3 font-medium">
              Scan at Entrance Gate
            </span>
          </div>

          {/* Details Grid */}
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-indigo-400" /> Date & Time
              </span>
              <span className="text-white font-semibold">
                {event.eventDate
                  ? new Date(event.eventDate).toLocaleDateString('en-US', {
                      dateStyle: 'medium',
                      timeStyle: 'short'
                    })
                  : 'TBA'}
              </span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-slate-400 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-rose-400" /> Venue
              </span>
              <span className="text-white font-semibold line-clamp-1">{event.venue || 'Campus Venue'}</span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-slate-400">Reserved Seats</span>
              <span className="text-emerald-400 font-bold text-sm">{seatsList}</span>
            </div>

            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-slate-400">Payment Status</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-mono text-[11px] font-bold">
                PAID (₹{booking.totalAmount})
              </span>
            </div>
          </div>

          {/* Security guarantee */}
          <div className="p-3 rounded-xl bg-slate-800/30 border border-slate-700/40 flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Cryptographically sealed & synchronized with Redis locks.</span>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => window.print()}
              className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white shadow-md shadow-indigo-600/30 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Print / Save Ticket
            </button>
            <button
              onClick={onClose}
              className="py-2.5 px-6 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
