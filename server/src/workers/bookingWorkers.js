const { Worker } = require('bullmq');
const Seat = require('../models/Seat');
const Booking = require('../models/Booking');
const redisClient = require('../config/redis');
const { sendTicketConfirmationEmail } = require('../utils/emailService');
const { createQueueConnection, scheduleHoldCleanup, closeQueues } = require('../queues/bookingQueues');
const startHoldExpirationWorker = require('../utils/holdExpirationWorker');

const activeWorkers = [];

/**
 * Sweep expired seat holds from MongoDB + Redis and notify connected clients.
 */
const sweepExpiredHolds = async (io) => {
  const now = new Date();
  const expiredSeats = await Seat.find({
    status: 'held',
    heldUntil: { $lt: now }
  });

  if (expiredSeats.length === 0) return 0;

  console.log(`[CleanupWorker] Releasing ${expiredSeats.length} expired seat hold(s)...`);

  for (const seat of expiredSeats) {
    seat.status = 'available';
    seat.heldBy = null;
    seat.heldUntil = null;
    await seat.save();

    if (redisClient && redisClient.status === 'ready') {
      await redisClient.del(`hold:${seat.eventId}:${seat._id}`);
    }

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

  return expiredSeats.length;
};

/**
 * Process Razorpay webhook events idempotently.
 */
const processWebhookPayload = async (payload, io) => {
  const { event: eventType, paymentEntity } = payload;
  if (!paymentEntity || !paymentEntity.order_id) return;

  const orderId = paymentEntity.order_id;
  const booking = await Booking.findOne({ 'paymentDetails.razorpayOrderId': orderId });
  if (!booking) {
    console.log(`[WebhookWorker] No booking found for order ${orderId}`);
    return;
  }

  if (eventType === 'payment.captured') {
    if (booking.status !== 'confirmed') {
      booking.status = 'confirmed';
      booking.paymentDetails.razorpayPaymentId = paymentEntity.id;
      booking.paymentDetails.paidAt = new Date();
      await booking.save();
    }
    console.log(`[WebhookWorker] Confirmed payment for booking ${booking.bookingReference}`);
  } else if (eventType === 'payment.failed') {
    if (booking.status === 'pending') {
      booking.status = 'cancelled';
      await booking.save();

      const seatIds = booking.seats.map((s) => s.seatId);
      await Seat.updateMany(
        { _id: { $in: seatIds }, bookingId: booking._id },
        { $set: { status: 'available', bookedBy: null, bookingId: null, heldBy: null, heldUntil: null } }
      );

      if (io) {
        booking.seats.forEach((s) => {
          io.to(`event_${booking.event}`).emit('seat_updated', {
            _id: s.seatId,
            seatNumber: s.seatNumber,
            status: 'available',
            heldBy: null
          });
        });
      }
    }
    console.log(`[WebhookWorker] Marked failed payment for booking ${booking.bookingReference}`);
  }
};

/**
 * Start BullMQ Workers for emails, hold cleanup, and payment webhooks.
 * Gracefully falls back to in-process interval cleanup if Redis is not ready.
 */
const startWorkers = async (io) => {
  if (!redisClient || redisClient.status !== 'ready') {
    console.warn('[BullMQ] Redis not ready — starting fallback in-process hold expiration worker.');
    startHoldExpirationWorker(io);
    return;
  }

  try {
    const connection = createQueueConnection();

    const emailWorker = new Worker(
      'ticket-emails',
      async (job) => {
        const result = await sendTicketConfirmationEmail(job.data);
        if (!result.success) {
          throw new Error(result.error || result.reason || 'Email delivery failed');
        }
        return result;
      },
      { connection, concurrency: 5 }
    );

    const cleanupWorker = new Worker(
      'hold-cleanup',
      async () => {
        const released = await sweepExpiredHolds(io);
        return { released };
      },
      { connection, concurrency: 1 }
    );

    const webhookWorker = new Worker(
      'payment-webhooks',
      async (job) => {
        await processWebhookPayload(job.data, io);
        return { processed: true };
      },
      { connection, concurrency: 3 }
    );

    for (const worker of [emailWorker, cleanupWorker, webhookWorker]) {
      worker.on('failed', (job, err) => {
        console.error(`[BullMQ] Job ${job?.id} in ${worker.name} failed:`, err.message);
      });
      activeWorkers.push(worker);
    }

    await scheduleHoldCleanup();
    console.log('[BullMQ] Started workers: ticket-emails, hold-cleanup, payment-webhooks');
  } catch (err) {
    console.warn('[BullMQ] Failed to start workers, using fallback sweeper:', err.message);
    startHoldExpirationWorker(io);
  }
};

const stopWorkers = async () => {
  await Promise.all(activeWorkers.map((w) => w.close()));
  await closeQueues();
};

module.exports = {
  startWorkers,
  stopWorkers,
  sweepExpiredHolds,
  processWebhookPayload
};
