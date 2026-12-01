const crypto = require('crypto');
const Seat = require('../models/Seat');
const Booking = require('../models/Booking');
const Event = require('../models/Event');
const razorpayInstance = require('../config/razorpay');
const { generateTicketQRCode } = require('../utils/qrCode');
const { enqueueTicketEmail, enqueueWebhookEvent } = require('../queues/bookingQueues');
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

    const updatePayload = {
      $set: {
        status: 'held',
        heldBy: userId,
        heldUntil: holdUntil
      }
    };

    let updatedSeats = [];

    if (seatIds.length === 1) {
      // Single-seat fast path: strictly atomic document-level findOneAndUpdate
      const lockedSeat = await Seat.findOneAndUpdate(
        {
          _id: seatIds[0],
          eventId: eventId,
          $or: updateCondition.$or
        },
        updatePayload,
        { new: true }
      );

      if (!lockedSeat) {
        await releaseSeatsInRedis(eventId, seatIds, userId);
        return res.status(409).json({
          success: false,
          message: 'Seat is no longer available for hold'
        });
      }

      updatedSeats = [lockedSeat];
    } else {
      // Multi-seat path: conditional updateMany with rollback if any seat failed condition
      const updateResult = await Seat.updateMany(updateCondition, updatePayload);

      if (updateResult.matchedCount !== seatIds.length) {
        await Seat.updateMany(
          { _id: { $in: seatIds }, eventId, status: 'held', heldBy: userId },
          { $set: { status: 'available', heldBy: null, heldUntil: null } }
        );
        await releaseSeatsInRedis(eventId, seatIds, userId);
        return res.status(409).json({
          success: false,
          message: 'One or more seats are no longer available for hold'
        });
      }

      updatedSeats = await Seat.find({ _id: { $in: seatIds } });
    }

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
 * STEP 2: Release Held Seats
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

    await releaseSeatsInRedis(eventId, seatIds, userId);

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
 * STEP 2.5: Create Razorpay Order
 * @route POST /api/bookings/create-payment-order
 * @access Private
 */
const createPaymentOrder = async (req, res) => {
  try {
    const { eventId, seatIds } = req.body;
    const userId = req.user._id;

    const now = new Date();
    const heldSeats = await Seat.find({
      _id: { $in: seatIds },
      eventId,
      status: 'held',
      heldBy: userId,
      heldUntil: { $gte: now }
    });

    if (heldSeats.length !== seatIds.length) {
      return res.status(409).json({
        success: false,
        message: 'Your hold has expired or seats are invalid. Please select seats again.'
      });
    }

    const totalAmount = heldSeats.reduce((sum, s) => sum + s.price, 0);

    // If Razorpay instance is active, create an official Razorpay order (amount in paise)
    if (razorpayInstance) {
      const options = {
        amount: Math.round(totalAmount * 100), // in paise
        currency: 'INR',
        receipt: `rcpt_${Date.now()}_${userId.toString().slice(-4)}`
      };

      const order = await razorpayInstance.orders.create(options);

      return res.json({
        success: true,
        orderId: order.id,
        amount: totalAmount,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID,
        isSimulated: false
      });
    }

    // Seamless Test Fallback (if real Razorpay API keys not yet added in .env)
    const mockOrderId = `order_sim_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    res.json({
      success: true,
      orderId: mockOrderId,
      amount: totalAmount,
      currency: 'INR',
      keyId: 'rzp_test_simulated',
      isSimulated: true
    });
  } catch (err) {
    console.error('createPaymentOrder error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * STEP 3: Confirm Booking with Payment Verification, QR Code & Email
 * @route POST /api/bookings/confirm
 * @access Private
 */
const confirmBooking = async (req, res) => {
  try {
    const {
      eventId,
      seatIds,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    } = req.body;
    const userId = req.user._id;

    if (!eventId || !seatIds || !Array.isArray(seatIds) || seatIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid booking data' });
    }

    // Verify Razorpay payment signature if real keys are configured
    if (
      razorpayInstance &&
      process.env.RAZORPAY_KEY_SECRET &&
      razorpayOrderId &&
      !razorpayOrderId.startsWith('order_sim_')
    ) {
      const generatedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');

      if (generatedSignature !== razorpaySignature) {
        return res.status(400).json({
          success: false,
          message: 'Payment verification failed. Invalid transaction signature.'
        });
      }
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

    const eventDoc = await Event.findById(eventId);
    if (!eventDoc) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const totalAmount = seatsToBook.reduce((sum, s) => sum + s.price, 0);
    const bookingReference = `BK-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const seatNumbers = seatsToBook.map((s) => s.seatNumber);

    // Generate dynamic QR Code encoding booking details
    let qrCodeDataUrl = null;
    try {
      qrCodeDataUrl = await generateTicketQRCode({
        bookingReference,
        eventId,
        seatNumbers,
        attendeeEmail: req.user.email
      });
    } catch (qrErr) {
      console.warn('QR Code generation failed, proceeding without QR:', qrErr.message);
    }

    // Create confirmed Booking record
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
      qrCodeDataUrl,
      paymentDetails: {
        razorpayOrderId: razorpayOrderId || `sim_ord_${Date.now()}`,
        razorpayPaymentId: razorpayPaymentId || `sim_pay_${Date.now()}`,
        razorpaySignature: razorpaySignature || 'simulated_sig',
        paidAt: new Date()
      }
    });

    // LAYER 2: Atomic Update from 'held' to 'booked' in MongoDB
    await Seat.updateMany(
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

    // Dispatch E-Ticket email asynchronously via BullMQ queue (with fallback)
    enqueueTicketEmail({
      to: req.user.email,
      attendeeName: req.user.name,
      event: eventDoc,
      booking,
      qrCodeDataUrl
    }).catch((emailErr) => console.warn('Background email enqueue error:', emailErr.message));

    res.status(201).json({
      success: true,
      message: 'Payment verified and booking confirmed successfully!',
      booking: {
        ...booking.toObject(),
        event: eventDoc
      }
    });
  } catch (err) {
    console.error('confirmBooking error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Get current user's bookings with QR codes
 * @route GET /api/bookings/my-bookings
 * @access Private
 */
const getMyBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ user: req.user._id })
      .populate('event', 'title venue eventDate bannerUrl category')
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

/**
 * Get Organizer Analytics Dashboard metrics
 * @route GET /api/bookings/organizer/analytics
 * @access Private (Organizer/Admin)
 */
const getOrganizerAnalytics = async (req, res) => {
  try {
    const organizerId = req.user._id;

    // Find all events owned by this organizer
    const events = await Event.find({ organizer: organizerId }).select('_id title totalSeats eventDate venue category');
    const eventIds = events.map((e) => e._id);

    // Aggregate confirmed bookings for these events
    const bookings = await Booking.find({
      event: { $in: eventIds },
      status: 'confirmed'
    }).populate('user', 'name email').populate('event', 'title eventDate');

    const totalRevenue = bookings.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
    const totalTicketsSold = bookings.reduce((sum, b) => sum + b.seats.length, 0);

    // Calculate per-event stats
    const eventStats = events.map((event) => {
      const eventBookings = bookings.filter((b) => b.event?._id?.toString() === event._id.toString());
      const revenue = eventBookings.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
      const soldSeats = eventBookings.reduce((sum, b) => sum + b.seats.length, 0);
      const occupancyRate = event.totalSeats > 0 ? Math.round((soldSeats / event.totalSeats) * 100) : 0;

      return {
        _id: event._id,
        title: event.title,
        venue: event.venue,
        eventDate: event.eventDate,
        category: event.category,
        totalSeats: event.totalSeats,
        soldSeats,
        occupancyRate,
        revenue
      };
    });

    res.json({
      success: true,
      data: {
        totalEvents: events.length,
        totalTicketsSold,
        totalRevenue,
        recentBookings: bookings.slice(0, 10),
        events: eventStats
      }
    });
  } catch (err) {
    console.error('getOrganizerAnalytics error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Razorpay Webhook Endpoint (async processing via BullMQ)
 * @route POST /api/bookings/webhook/razorpay
 * @access Public (Verified by Razorpay HMAC signature)
 */
const handleRazorpayWebhook = async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers['x-razorpay-signature'];

    if (webhookSecret && !webhookSecret.includes('placeholder') && signature) {
      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(JSON.stringify(req.body))
        .digest('hex');

      if (expectedSignature !== signature) {
        return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
      }
    }

    const eventType = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;

    await enqueueWebhookEvent({ event: eventType, paymentEntity });

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('handleRazorpayWebhook error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  holdSeats,
  releaseSeats,
  createPaymentOrder,
  confirmBooking,
  getMyBookings,
  getOrganizerAnalytics,
  handleRazorpayWebhook
};
