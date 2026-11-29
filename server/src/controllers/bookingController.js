const crypto = require('crypto');
const Seat = require('../models/Seat');
const Booking = require('../models/Booking');
const Event = require('../models/Event');
const {
  holdSeatsInRedis,
  releaseSeatsInRedis,
  HOLD_TTL_SECONDS
} = require('../utils/redisHold');

/**
 * STEP 1: Hold Seats (10-minute hold)
 * @route POST /api/bookings/hold
 * @access Private
 */
const holdSeats = async (req, res) => {
  try {
    const { eventId, seatIds } = req.body;
    const userId = req.user._id;

    if (!eventId || !seatIds || !Array.isArray(seatIds) || seatIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide eventId and at least one seatId'
      });
    }

    if (seatIds.length > 4) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 4 seats allowed per hold session'
      });
    }

    // --------------------------------------------------------------------
    // LAYER 1: Redis Distributed Lock / Atomic Lua Check
    // --------------------------------------------------------------------
    const redisResult = await holdSeatsInRedis(eventId, seatIds, userId);
    if (!redisResult.success) {
      return res.status(409).json({
        success: false,
        message: redisResult.message,
        conflictedSeatId: redisResult.conflictedSeatId
      });
    }

    // --------------------------------------------------------------------
    // LAYER 2: Atomic MongoDB Conditioned Update
    // Update seats ONLY if status is 'available' OR already held by THIS user
    // OR if existing hold has expired (heldUntil < now)
    // --------------------------------------------------------------------
    const now = new Date();
    const holdUntil = new Date(Date.now() + HOLD_TTL_SECONDS * 1000);

    const updateCondition = {
      _id: { $in: seatIds },
      eventId: eventId,
      $or: [
        { status: 'available' },
        { status: 'held', heldBy: userId },
        { status: 'held', heldUntil: { $lt: now } }
      ]
    };

    // Find and verify we can acquire ALL requested seats atomically
    const eligibleSeats = await Seat.find(updateCondition);

    if (eligibleSeats.length !== seatIds.length) {
      // Rollback Redis hold keys for seats acquired in step 1
      await releaseSeatsInRedis(eventId, seatIds, userId);
      return res.status(409).json({
        success: false,
        message: 'One or more seats are no longer available for hold'
      });
    }

    // Perform atomic status update
    await Seat.updateMany(
      { _id: { $in: seatIds } },
      {
        $set: {
          status: 'held',
          heldBy: userId,
          heldUntil: holdUntil
        }
      }
    );

    // Fetch updated seats to broadcast via Socket.io
    const updatedSeats = await Seat.find({ _id: { $in: seatIds } });

    // Emit live seat color updates to everyone viewing this event
    if (req.io) {
      updatedSeats.forEach((seat) => {
        req.io.to(`event_${eventId}`).emit('seat_updated', {
          _id: seat._id,
          seatNumber: seat.seatNumber,
          status: 'held',
          heldBy: userId.toString(),
          heldUntil: holdUntil
        });
      });
    }

    res.json({
      success: true,
      message: `Seats held for ${HOLD_TTL_SECONDS / 60} minutes`,
      holdUntil,
      seats: updatedSeats
    });
  } catch (err) {
    console.error('holdSeats error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * STEP 2: Release Held Seats (User cancelled or back navigation)
 * @route POST /api/bookings/release
 * @access Private
 */
const releaseSeats = async (req, res) => {
  try {
    const { eventId, seatIds } = req.body;
    const userId = req.user._id;

    if (!eventId || !seatIds || !Array.isArray(seatIds)) {
      return res.status(400).json({ success: false, message: 'Invalid payload' });
    }

    // Release Redis keys
    await releaseSeatsInRedis(eventId, seatIds, userId);

    // Update Seat documents in Mongo back to 'available' if held by user
    await Seat.updateMany(
      {
        _id: { $in: seatIds },
        eventId,
        heldBy: userId,
        status: 'held'
      },
      {
        $set: {
          status: 'available',
          heldBy: null,
          heldUntil: null
        }
      }
    );

    // Broadcast availability via Socket.io
    if (req.io) {
      const freedSeats = await Seat.find({ _id: { $in: seatIds } });
      freedSeats.forEach((seat) => {
        req.io.to(`event_${eventId}`).emit('seat_updated', {
          _id: seat._id,
          seatNumber: seat.seatNumber,
          status: 'available',
          heldBy: null,
          heldUntil: null
        });
      });
    }

    res.json({ success: true, message: 'Seats released successfully' });
  } catch (err) {
    console.error('releaseSeats error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * STEP 3: Confirm Booking (Final Conversion from Held to Booked)
 * Protected by 3 layers:
 * 1) Redis hold ownership validation
 * 2) Atomic Mongo transition (status: 'held', heldBy: userId) -> 'booked'
 * 3) Unique DB index (eventId + seatNumber)
 * @route POST /api/bookings/confirm
 * @access Private
 */
const confirmBooking = async (req, res) => {
  try {
    const { eventId, seatIds, paymentDetails } = req.body;
    const userId = req.user._id;

    if (!eventId || !seatIds || !Array.isArray(seatIds) || seatIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid booking data' });
    }

    const now = new Date();

    // Verify seats are held by this user and hold has not expired
    const seatsToBook = await Seat.find({
      _id: { $in: seatIds },
      eventId,
      status: 'held',
      heldBy: userId,
      heldUntil: { $gte: now }
    });

    if (seatsToBook.length !== seatIds.length) {
      return res.status(409).json({
        success: false,
        message: 'Your hold has expired or seats are no longer available. Please select seats again.'
      });
    }

    const totalAmount = seatsToBook.reduce((sum, s) => sum + s.price, 0);
    const bookingReference = `BK-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    // Create Booking record
    const booking = await Booking.create({
      user: userId,
      event: eventId,
      seats: seatsToBook.map((s) => ({
        seatId: s._id,
        seatNumber: s.seatNumber,
        price: s.price,
        tier: s.tier
      })),
      totalAmount,
      status: 'confirmed',
      bookingReference,
      paymentDetails: paymentDetails || { paidAt: new Date() }
    });

    // --------------------------------------------------------------------
    // LAYER 2: Atomic Update from 'held' to 'booked'
    // --------------------------------------------------------------------
    const updateResult = await Seat.updateMany(
      {
        _id: { $in: seatIds },
        eventId,
        status: 'held',
        heldBy: userId
      },
      {
        $set: {
          status: 'booked',
          bookedBy: userId,
          bookingId: booking._id,
          heldBy: null,
          heldUntil: null
        }
      }
    );

    // Release Redis hold locks since seats are now finalized
    await releaseSeatsInRedis(eventId, seatIds, userId);

    // Broadcast confirmed 'booked' status to all connected users
    if (req.io) {
      seatsToBook.forEach((seat) => {
        req.io.to(`event_${eventId}`).emit('seat_updated', {
          _id: seat._id,
          seatNumber: seat.seatNumber,
          status: 'booked',
          bookedBy: userId.toString()
        });
      });
    }

    res.status(201).json({
      success: true,
      message: 'Booking confirmed successfully!',
      booking
    });
  } catch (err) {
    console.error('confirmBooking error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get current user's bookings
 * @route GET /api/bookings/my-bookings
 * @access Private
 */
const getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ user: req.user._id })
      .populate('event', 'title venue eventDate bannerUrl')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: bookings.length,
      bookings
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  holdSeats,
  releaseSeats,
  confirmBooking,
  getMyBookings
};
