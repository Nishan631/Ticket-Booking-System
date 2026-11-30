const redisClient = require('../config/redis');

// 10-minute hold window in seconds
const HOLD_TTL_SECONDS = 600;

/**
 * Lua Script for Atomic Multi-Seat Hold:
 * KEYS: Array of Redis keys for the seats, e.g., ["hold:event_123:seat_456", ...]
 * ARGV[1]: userId
 * ARGV[2]: TTL in seconds (600)
 * 
 * Logic:
 * Checks all keys first. If any single key already exists (is held), returns { 0, conflicting_key }.
 * If all keys are free, sets all keys to userId with EX ttl, returns { 1, "OK" }.
 * This ensures strict all-or-nothing hold atomicity without race conditions.
 */
const ACQUIRE_SEATS_LUA = `
for i, key in ipairs(KEYS) do
  local currentVal = redis.call('get', key)
  if currentVal and currentVal ~= ARGV[1] then
    return {0, key}
  end
end

for i, key in ipairs(KEYS) do
  redis.call('set', key, ARGV[1], 'EX', tonumber(ARGV[2]))
end

return {1, 'OK'}
`;

/**
 * Lua Script for Atomic Multi-Seat Release:
 * Only deletes a key if the caller is the holder (ARGV[1] == userId).
 */
const RELEASE_SEATS_LUA = `
for i, key in ipairs(KEYS) do
  local currentVal = redis.call('get', key)
  if currentVal == ARGV[1] then
    redis.call('del', key)
  end
end
return 1
`;

/**
 * Acquire Redis Hold on Seats (Layer 1)
 */
const holdSeatsInRedis = async (eventId, seatIds, userId) => {
  if (!redisClient || redisClient.status !== 'ready') {
    // If Redis is not connected, gracefully allow proceeding to DB atomic layer
    return { success: true, bypassed: true };
  }

  const keys = seatIds.map((seatId) => `hold:${eventId}:${seatId}`);

  try {
    const result = await redisClient.eval(
      ACQUIRE_SEATS_LUA,
      keys.length,
      ...keys,
      userId.toString(),
      HOLD_TTL_SECONDS
    );

    if (result[0] === 1) {
      return { success: true, ttlSeconds: HOLD_TTL_SECONDS };
    } else {
      const conflictedKey = result[1];
      const conflictedSeatId = conflictedKey.split(':')[2];
      return {
        success: false,
        message: 'One or more selected seats are currently held by another user',
        conflictedSeatId
      };
    }
  } catch (err) {
    console.error('[RedisHold] Error running Lua script:', err);
    // Fallback to Mongo atomic layer if Redis fails unexpectedly
    return { success: true, error: err.message, bypassed: true };
  }
};

/**
 * Release Redis Hold on Seats
 */
const releaseSeatsInRedis = async (eventId, seatIds, userId) => {
  if (!redisClient || redisClient.status !== 'ready') {
    return { success: true };
  }

  const keys = seatIds.map((seatId) => `hold:${eventId}:${seatId}`);

  try {
    await redisClient.eval(
      RELEASE_SEATS_LUA,
      keys.length,
      ...keys,
      userId.toString()
    );
    return { success: true };
  } catch (err) {
    console.error('[RedisRelease] Error running release Lua:', err);
    return { success: false, error: err.message };
  }
};

/**
 * Check if a seat is held in Redis
 */
const getSeatHoldStatus = async (eventId, seatId) => {
  if (!redisClient || redisClient.status !== 'ready') {
    return null;
  }
  const key = `hold:${eventId}:${seatId}`;
  const [holder, ttl] = await Promise.all([
    redisClient.get(key),
    redisClient.ttl(key)
  ]);
  return holder ? { holder, ttl } : null;
};

module.exports = {
  HOLD_TTL_SECONDS,
  holdSeatsInRedis,
  releaseSeatsInRedis,
  getSeatHoldStatus
};
