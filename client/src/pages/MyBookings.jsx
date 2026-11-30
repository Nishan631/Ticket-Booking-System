import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import API from '../api/client';
import ETicketModal from '../components/ETicketModal';
import { Ticket, Calendar, MapPin, ArrowRight, QrCode, CheckCircle } from 'lucide-react';

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedBookingForTicket, setSelectedBookingForTicket] = useState(null);

  useEffect(() => {
    fetchBookings();
  }, []);

  const fetchBookings = async () => {
    try {
      const res = await API.get('/bookings/my-bookings');
      if (res.data.success) {
        setBookings(res.data.bookings);
      }
    } catch (err) {
      console.error('Failed to load bookings:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex items-center justify-between mb-8 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-3xl font-black text-white">My Booked Tickets</h1>
          <p className="text-xs text-slate-400 mt-1">Confirmed reservations with zero double-booking guarantee</p>
        </div>
        <Link
          to="/"
          className="text-xs font-semibold px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 transition-all"
        >
          Explore More Events
        </Link>
      </div>

      {loading ? (
        <div className="py-20 text-center text-slate-400">Loading your tickets...</div>
      ) : bookings.length === 0 ? (
        <div className="text-center py-20 bg-slate-900/60 rounded-3xl border border-dashed border-slate-800 p-8">
          <Ticket className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-white">No tickets booked yet</h3>
          <p className="text-xs text-slate-400 mt-1 mb-6">Select an event to pick your seats and reserve now.</p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-bold px-5 py-2.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-500"
          >
            Browse Events
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {bookings.map((booking) => (
            <div
              key={booking._id}
              className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-mono text-[10px] font-bold uppercase tracking-wider">
                    {booking.status}
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    Ref: <strong className="text-slate-200">{booking.bookingReference}</strong>
                  </span>
                </div>

                <h3 className="text-xl font-bold text-white">{booking.event?.title}</h3>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                    {new Date(booking.event?.eventDate).toLocaleDateString('en-US', {
                      dateStyle: 'medium',
                      timeStyle: 'short'
                    })}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-400" />
                    {booking.event?.venue}
                  </span>
                </div>

                {/* Confirmed Seats Badges */}
                <div className="flex flex-wrap gap-2 pt-2">
                  {booking.seats.map((seat, idx) => (
                    <span
                      key={idx}
                      className="text-xs px-2.5 py-1 rounded-lg bg-slate-800 text-indigo-300 border border-slate-700 font-semibold"
                    >
                      Seat {seat.seatNumber} ({seat.tier}) - ₹{seat.price}
                    </span>
                  ))}
                </div>
              </div>

              {/* Action & Total */}
              <div className="flex md:flex-col items-center md:items-end justify-between w-full md:w-auto pt-4 md:pt-0 border-t md:border-t-0 border-slate-800 gap-3">
                <div className="text-left md:text-right">
                  <span className="text-xs text-slate-400">Total Paid</span>
                  <div className="text-2xl font-black text-emerald-400">₹{booking.totalAmount}</div>
                </div>

                <button
                  onClick={() => setSelectedBookingForTicket(booking)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 text-white text-xs font-bold shadow-md shadow-indigo-500/20 flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <QrCode className="w-4 h-4" />
                  View E-Ticket
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View E-Ticket Modal */}
      {selectedBookingForTicket && (
        <ETicketModal
          booking={selectedBookingForTicket}
          onClose={() => setSelectedBookingForTicket(null)}
        />
      )}
    </div>
  );
}
