import React, { useState, useEffect } from 'react';
import API from '../api/client';
import {
  TrendingUp,
  Ticket,
  Calendar,
  Users,
  IndianRupee,
  Layers,
  ArrowUpRight,
  ShieldCheck
} from 'lucide-react';

export default function OrganizerDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const fetchAnalytics = async () => {
    try {
      setLoading(true);
      const res = await API.get('/bookings/organizer/analytics');
      if (res.data.success) {
        setData(res.data.data);
      }
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
      setError(err.response?.data?.message || 'Failed to load organizer analytics');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate-400">Loading organizer metrics and occupancy...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center text-slate-400">
        <p className="text-rose-400">{error || 'No data found'}</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-semibold uppercase tracking-wider mb-2">
            <ShieldCheck className="w-3.5 h-3.5" /> High-Concurrency Organizer Portal
          </div>
          <h1 className="text-3xl font-black text-white">Event Performance Dashboard</h1>
          <p className="text-xs text-slate-400 mt-1">
            Real-time occupancy metrics, ticket sales, and verified payment revenue.
          </p>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Revenue</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <IndianRupee className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <span className="text-3xl font-black text-white">₹{data.totalRevenue.toLocaleString()}</span>
            <span className="text-xs text-emerald-400 block mt-1 font-medium">Verified via Razorpay</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Tickets Sold</span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
              <Ticket className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <span className="text-3xl font-black text-white">{data.totalTicketsSold}</span>
            <span className="text-xs text-indigo-400 block mt-1 font-medium">0 Double-Bookings</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Active Events</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <span className="text-3xl font-black text-white">{data.totalEvents}</span>
            <span className="text-xs text-purple-400 block mt-1 font-medium">Published on Campus</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Lock Duration</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4">
            <span className="text-3xl font-black text-white">10 Mins</span>
            <span className="text-xs text-amber-400 block mt-1 font-medium">Redis Hold TTL</span>
          </div>
        </div>
      </div>

      {/* Events Occupancy Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
        <div className="p-6 border-b border-slate-800">
          <h2 className="text-lg font-bold text-white">Event Seating Occupancy & Revenue</h2>
          <p className="text-xs text-slate-400 mt-1">Live tracking of seat fill rate per published event</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-800/50 text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-6 font-semibold">Event Name</th>
                <th className="py-3 px-6 font-semibold">Date</th>
                <th className="py-3 px-6 font-semibold">Venue</th>
                <th className="py-3 px-6 font-semibold">Occupancy</th>
                <th className="py-3 px-6 font-semibold text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-300">
              {data.events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No events published yet.
                  </td>
                </tr>
              ) : (
                data.events.map((evt) => (
                  <tr key={evt._id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-4 px-6 font-semibold text-white">
                      {evt.title}
                      <span className="block text-[10px] text-indigo-400 font-mono mt-0.5">{evt.category}</span>
                    </td>
                    <td className="py-4 px-6 text-slate-400">
                      {new Date(evt.eventDate).toLocaleDateString('en-US', { dateStyle: 'medium' })}
                    </td>
                    <td className="py-4 px-6 text-slate-400 line-clamp-1">{evt.venue}</td>
                    <td className="py-4 px-6">
                      <div className="w-full max-w-[140px]">
                        <div className="flex justify-between text-[11px] font-medium mb-1">
                          <span>{evt.soldSeats} / {evt.totalSeats}</span>
                          <span className="text-indigo-400 font-bold">{evt.occupancyRate}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-600"
                            style={{ width: `${Math.min(100, evt.occupancyRate)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-6 text-right font-bold text-emerald-400 text-sm">
                      ₹{evt.revenue.toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
        <h2 className="text-lg font-bold text-white mb-4">Recent Confirmed Bookings</h2>
        <div className="divide-y divide-slate-800">
          {data.recentBookings.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No bookings made yet.</p>
          ) : (
            data.recentBookings.map((b) => (
              <div key={b._id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-white">{b.user?.name || 'Student'}</span>
                  <span className="text-slate-400 block text-[11px]">
                    {b.event?.title} • {b.seats.map((s) => s.seatNumber).join(', ')}
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-mono text-indigo-400 font-bold">{b.bookingReference}</span>
                  <span className="block text-emerald-400 font-semibold">₹{b.totalAmount}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
