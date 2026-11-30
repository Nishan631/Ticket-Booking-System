import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import API from '../api/client';
import { socket } from '../api/socket';
import { useAuth } from '../context/AuthContext';
import SvgSeatPicker from '../components/SvgSeatPicker';
import {
  Calendar,
  MapPin,
  ArrowLeft,
  Timer,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Lock,
  Loader2
} from 'lucide-react';

export default function SeatPickerPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [isHolding, setIsHolding] = useState(false);
  const [holdUntil, setHoldUntil] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0); // in seconds
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successBooking, setSuccessBooking] = useState(null);

  // Fetch initial event & seats
  useEffect(() => {
    fetchEventAndSeats();

    // Socket.io room join for live color updates
    socket.emit('join_event', id);

    socket.on('seat_updated', (updatedSeat) => {
      setSeats((prevSeats) =>
        prevSeats.map((seat) =>
          seat._id === updatedSeat._id ? { ...seat, ...updatedSeat } : seat
        )
      );

      // Deselect if seat was acquired/booked by someone else
      if (updatedSeat.heldBy !== user?._id && updatedSeat.bookedBy !== user?._id) {
        setSelectedSeats((prev) => prev.filter((s) => s._id !== updatedSeat._id));
      }
    });

    return () => {
      socket.emit('leave_event', id);
      socket.off('seat_updated');
    };
  }, [id, user]);

  // Hold Timer countdown
  useEffect(() => {
    if (!holdUntil) return;

    const interval = setInterval(() => {
      const remainingMs = new Date(holdUntil).getTime() - Date.now();
      const remainingSec = Math.max(0, Math.floor(remainingMs / 1000));
      setTimeLeft(remainingSec);

      if (remainingSec === 0) {
        clearInterval(interval);
        setIsHolding(false);
        setHoldUntil(null);
        setSelectedSeats([]);
        setErrorMsg('Your 10-minute hold expired. The seats have been released.');
        fetchEventAndSeats();
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [holdUntil]);

  const fetchEventAndSeats = async () => {
    try {
      setLoading(true);
      const [eventRes, seatsRes] = await Promise.all([
        API.get(`/events/${id}`),
        API.get(`/events/${id}/seats`)
      ]);

      if (eventRes.data.success) {
        setEvent(eventRes.data.data);
      }
      if (seatsRes.data.success) {
        setSeats(seatsRes.data.data);
      }
    } catch (err) {
      console.error('Error fetching event/seats:', err);
      setErrorMsg('Failed to load event seat map.');
    } finally {
      setLoading(false);
    }
  };

  const handleSeatClick = (clickedSeat) => {
    if (!user) {
      alert('Please log in first to pick and reserve seats!');
      navigate('/login');
      return;
    }

    if (isHolding) {
      // Cannot change seats while actively holding. Must release or confirm.
      return;
    }

    setSelectedSeats((prev) => {
      const exists = prev.some((s) => s._id === clickedSeat._id);
      if (exists) {
        return prev.filter((s) => s._id !== clickedSeat._id);
      } else {
        if (prev.length >= 4) {
          alert('You can select a maximum of 4 seats per booking.');
          return prev;
        }
        return [...prev, clickedSeat];
      }
    });
  };

  // STEP 1: Acquire 10-minute Redis Hold
  const handleHoldSeats = async () => {
    if (!user) {
      navigate('/login');
      return;
    }

    setErrorMsg('');
    setActionLoading(true);
    try {
      const res = await API.post('/bookings/hold', {
        eventId: id,
        seatIds: selectedSeats.map((s) => s._id)
      });

      if (res.data.success) {
        setIsHolding(true);
        setHoldUntil(res.data.holdUntil);
      }
    } catch (err) {
      console.error('Hold error:', err);
      setErrorMsg(
        err.response?.data?.message || 'Failed to hold selected seats. Please choose other seats.'
      );
      // Refresh seat status to reflect any newly occupied seats
      fetchEventAndSeats();
    } finally {
      setActionLoading(false);
    }
  };

  // STEP 2: Release Hold voluntarily
  const handleReleaseSeats = async () => {
    setActionLoading(true);
    try {
      await API.post('/bookings/release', {
        eventId: id,
        seatIds: selectedSeats.map((s) => s._id)
      });
      setIsHolding(false);
      setHoldUntil(null);
      setSelectedSeats([]);
      fetchEventAndSeats();
    } catch (err) {
      console.error('Release error:', err);
    } finally {
      setActionLoading(false);
    }
  };

  // STEP 3: Confirm Booking (Atomic MongoDB write with unique index)
  const handleConfirmBooking = async () => {
    setActionLoading(true);
    setErrorMsg('');
    try {
      const res = await API.post('/bookings/confirm', {
        eventId: id,
        seatIds: selectedSeats.map((s) => s._id)
      });

      if (res.data.success) {
        setIsHolding(false);
        setHoldUntil(null);
        setSuccessBooking(res.data.booking);
      }
    } catch (err) {
      console.error('Confirm booking error:', err);
      setErrorMsg(err.response?.data?.message || 'Booking confirmation failed.');
    } finally {
      setActionLoading(false);
    }
  };

  const totalPrice = selectedSeats.reduce((sum, seat) => sum + (seat.price || 0), 0);

  // Format mm:ss
  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate-400">Loading interactive seat layout...</p>
      </div>
    );
  }

  if (successBooking) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-black text-white">Booking Confirmed!</h2>
          <p className="text-xs text-slate-400 mt-1">
            Zero double-booking verified. Your seats are permanently locked.
          </p>

          <div className="my-6 p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 text-left space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Booking Ref:</span>
              <span className="font-mono font-bold text-indigo-400">{successBooking.bookingReference}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Event:</span>
              <span className="font-semibold text-white">{event.title}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">Confirmed Seats:</span>
              <span className="font-bold text-emerald-400">
                {successBooking.seats.map((s) => s.seatNumber).join(', ')}
              </span>
            </div>
            <div className="flex justify-between text-xs pt-2 border-t border-slate-700">
              <span className="text-slate-400">Total Paid:</span>
              <span className="font-bold text-white text-sm">₹{successBooking.totalAmount}</span>
            </div>
          </div>

          <div className="flex gap-3">
            <Link
              to="/"
              className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
            >
              Browse More Events
            </Link>
            <Link
              to="/my-bookings"
              className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-md shadow-indigo-600/30 transition-all"
            >
              View My Tickets
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Top back navigation & event overview */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-800">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white mb-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to events
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-white">{event?.title}</h1>
          <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              {new Date(event?.eventDate).toLocaleDateString('en-US', {
                dateStyle: 'full',
                timeStyle: 'short'
              })}
            </span>
            <span className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-rose-400" />
              {event?.venue}
            </span>
          </div>
        </div>

        {/* Selected Seats summary chip */}
        <div className="flex items-center gap-4 bg-slate-900 border border-slate-800 px-5 py-3 rounded-2xl shadow-lg">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-slate-400 block font-medium">Selected</span>
            <span className="text-base font-bold text-white">
              {selectedSeats.length > 0
                ? selectedSeats.map((s) => s.seatNumber).join(', ')
                : 'None'}
            </span>
          </div>
          <div className="h-8 w-px bg-slate-800" />
          <div>
            <span className="text-[11px] uppercase tracking-wider text-slate-400 block font-medium">Subtotal</span>
            <span className="text-base font-bold text-emerald-400">₹{totalPrice}</span>
          </div>
        </div>
      </div>

      {/* Main Workspace: SVG Seat Picker + Reservation Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <div className="lg:col-span-3">
          {errorMsg && (
            <div className="mb-4 flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <SvgSeatPicker
            layoutConfig={event?.layoutConfig}
            seats={seats}
            selectedSeats={selectedSeats}
            onSeatClick={handleSeatClick}
            currentUserId={user?._id}
          />
        </div>

        {/* Sidebar Reservation Card */}
        <div className="lg:col-span-1">
          <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6 sticky top-24 shadow-xl">
            <h3 className="text-base font-bold text-white mb-2">Reservation</h3>

            {/* Hold Timer Card if currently holding */}
            {isHolding && (
              <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Timer className="w-4 h-4 animate-spin text-amber-400" />
                    <span>Hold Expires In:</span>
                  </div>
                  <span className="font-mono text-sm font-bold text-amber-300">
                    {formatTime(timeLeft)}
                  </span>
                </div>
                <p className="text-[10px] text-amber-200/70 mt-1">
                  Seats are locked in Redis for 10 minutes. Nobody else can reserve them.
                </p>
              </div>
            )}

            {selectedSeats.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed mb-6">
                Click on any open seat in the interactive layout to choose up to 4 seats.
              </p>
            ) : (
              <div className="space-y-3 mb-6">
                {selectedSeats.map((seat) => (
                  <div
                    key={seat._id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 text-xs"
                  >
                    <div>
                      <span className="font-bold text-white">Seat {seat.seatNumber}</span>
                      <span className="text-slate-400 block text-[10px]">{seat.tier} Tier</span>
                    </div>
                    <span className="font-semibold text-emerald-400">₹{seat.price}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-4 border-t border-slate-800 space-y-2 mb-6">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Hold Timer:</span>
                <span className="text-slate-300 font-medium">10 Minutes Window</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-white">
                <span>Total Amount:</span>
                <span className="text-emerald-400">₹{totalPrice}</span>
              </div>
            </div>

            {/* Action Buttons based on Hold Status */}
            {!isHolding ? (
              <button
                disabled={selectedSeats.length === 0 || actionLoading}
                onClick={handleHoldSeats}
                className={`w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg ${
                  selectedSeats.length > 0 && !actionLoading
                    ? 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 text-white shadow-indigo-500/25 cursor-pointer'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                {actionLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Locking Seats in Redis...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Hold Seats (10 mins)</span>
                  </>
                )}
              </button>
            ) : (
              <div className="space-y-2">
                <button
                  disabled={actionLoading}
                  onClick={handleConfirmBooking}
                  className="w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-lg shadow-emerald-500/25 cursor-pointer transition-all"
                >
                  {actionLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Confirming Atomic Lock...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirm & Reserve Now</span>
                    </>
                  )}
                </button>

                <button
                  disabled={actionLoading}
                  onClick={handleReleaseSeats}
                  className="w-full py-2.5 rounded-xl font-medium text-xs text-slate-400 hover:text-rose-400 hover:bg-slate-800/60 transition-colors"
                >
                  Cancel & Release Seats
                </button>
              </div>
            )}

            {/* Concurrency protection indicator */}
            <div className="mt-5 p-3 rounded-xl bg-slate-800/40 border border-slate-700/50 flex items-start gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              <span>
                Protected by 3-Layer anti-collision: Redis distributed hold, Mongo atomic condition, and unique compound indexing.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
