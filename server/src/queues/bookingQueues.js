const { Queue } = require('bullmq');
const IORedis = require('ioredis');
const redisClient = require('../config/redis');
const { sendTicketConfirmationEmail } = require('../utils/emailService');

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

const createQueueConnection = () =>
  new IORedis(REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy(times) {
      return Math.min(times * 200, 2000);
    }
  });

const defaultJobOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000
  },
  removeOnComplete: 100,
  removeOnFail: 200
};

let emailQueue = null;
let cleanupQueue = null;
let webhookQueue = null;

const getQueues = () => {
  if (!redisClient || redisClient.status !== 'ready') {
    return null;
  }

  if (!emailQueue) {
    const connection = createQueueConnection();
    emailQueue = new Queue('ticket-emails', { connection, defaultJobOptions });
    cleanupQueue = new Queue('hold-cleanup', { connection, defaultJobOptions });
    webhookQueue = new Queue('payment-webhooks', {
      connection,
      defaultJobOptions: {
        ...defaultJobOptions,
        attempts: 5
      }
    });
  }

  return { emailQueue, cleanupQueue, webhookQueue };
};

/**
 * Enqueue E-Ticket email delivery with BullMQ retries.
 * Falls back to direct async send if Redis is unavailable.
 */
const enqueueTicketEmail = async (payload) => {
  const queues = getQueues();
  if (!queues) {
    return sendTicketConfirmationEmail(payload);
  }

  const job = await queues.emailQueue.add('send-ticket-email', payload);
  console.log(`[BullMQ] Enqueued email job ${job.id} for ${payload.to}`);
  return { queued: true, jobId: job.id };
};

/**
 * Enqueue Razorpay webhook event for resilient background processing.
 */
const enqueueWebhookEvent = async (payload) => {
  const queues = getQueues();
  if (!queues) {
    console.warn('[BullMQ] Redis unavailable, webhook queued skipped:', payload.event);
    return { queued: false };
  }

  const job = await queues.webhookQueue.add('process-razorpay-webhook', payload);
  console.log(`[BullMQ] Enqueued webhook job ${job.id} (${payload.event})`);
  return { queued: true, jobId: job.id };
};

/**
 * Schedule repeatable expired-hold cleanup job every 15 seconds.
 */
const scheduleHoldCleanup = async () => {
  const queues = getQueues();
  if (!queues) return false;

  await queues.cleanupQueue.add(
    'sweep-expired-holds',
    {},
    {
      repeat: { every: 15000 },
      jobId: 'repeat-hold-sweep'
    }
  );
  console.log('[BullMQ] Scheduled repeatable hold-cleanup job (every 15s)');
  return true;
};

const closeQueues = async () => {
  await Promise.all([
    emailQueue?.close(),
    cleanupQueue?.close(),
    webhookQueue?.close()
  ]);
};

module.exports = {
  createQueueConnection,
  getQueues,
  enqueueTicketEmail,
  enqueueWebhookEvent,
  scheduleHoldCleanup,
  closeQueues
};
