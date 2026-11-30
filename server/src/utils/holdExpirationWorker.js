const Seat = require('../models/Seat');
const redisClient = require('../config/redis');

/**
 * Background worker that checks for expired holds every 15 seconds.
 * If heldUntil < now and status === 'held', releases the seat back to 'available'
 * and broadcasts the real-time release event via Socket.io.
 */
const startHoldExpirationWorker = (io) => {
  console.log('[HoldSweeper] Started background expiration worker (runs every 15s)');

  setInterval(async () => {
    try {
      const now = new Date();
      // Find all seats whose hold duration has elapsed
      const expiredSeats = await Seat.find({
        status: 'held',
        heldUntil: { $lt: now }
      });

      if (expiredSeats.length > 0) {
        console.log(`[HoldSweeper] Found ${expiredSeats.length} expired seat hold(s). Releasing...`);

        for (const seat of expiredSeats) {
          // Reset seat in MongoDB
          seat.status = 'available';
          seat.heldBy = null;
          seat.heldUntil = null;
          await seat.save();

          // Clear Redis key if present
          if (redisClient && redisClient.status === 'ready') {
            await redisClient.del(`hold:${seat.eventId}:${seat._id}`);
          }

          // Emit real-time status update to viewers
          if (io) {
            io.to(`event_${seat.eventId}`).emit('seat_updated', {
              _id: seat._id,
              seatNumber: seat.seatNumber,
              status: 'available',
              heldBy: null,
              heldUntil: null
            });
          }
        }
      }
    } catch (err) {
      console.error('[HoldSweeper] Error in sweep cycle:', err.message);
    }
  }, 15000);
};

module.exports = startHoldExpirationWorker;
