/**
 * Zero-Dependency Concurrent Load Test Runner
 * Run via: node tests/run-concurrency-test.js
 *
 * Proves zero double-booking by firing 500 simultaneous HTTP requests
 * from 500 distinct users at the exact same seat.
 * Expected result: exactly 1 succeeds (HTTP 200) and 499 are blocked (HTTP 409).
 */

const SERVER_URL = process.env.TARGET_URL || `http://127.0.0.1:${process.env.PORT || 5000}/api`;
const CONCURRENT_REQUESTS = Number(process.env.CONCURRENT_REQUESTS || 500);
const BATCH_SIZE = 25;

async function isServerHealthy() {
  try {
    const res = await fetch(`${SERVER_URL}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

async function registerTestUsers(count) {
  const runId = Date.now();
  const tokens = [];

  for (let start = 0; start < count; start += BATCH_SIZE) {
    const end = Math.min(start + BATCH_SIZE, count);
    const batch = [];

    for (let i = start; i < end; i++) {
      batch.push(
        fetch(`${SERVER_URL}/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `LoadTester_${i}`,
            email: `loadtest_${runId}_${i}@campus.edu`,
            password: 'password123',
            role: 'user'
          })
        }).then(async (res) => {
          const body = await res.json();
          if (!res.ok || !body.data?.token) {
            throw new Error(`Failed to register test user ${i}: ${body.message || res.status}`);
          }
          return body.data.token;
        })
      );
    }

    const batchTokens = await Promise.all(batch);
    tokens.push(...batchTokens);
  }

  return tokens;
}

async function getTargetEventAndSeat() {
  const eventsRes = await fetch(`${SERVER_URL}/events`);
  const eventsData = await eventsRes.json();

  if (!eventsRes.ok || !eventsData.data?.length) {
    throw new Error('No events found. Run "npm run seed" in server/ first.');
  }

  const event = eventsData.data[0];
  const seatsRes = await fetch(`${SERVER_URL}/events/${event._id}/seats`);
  const seatsData = await seatsRes.json();

  const availableSeat = seatsData.data?.find((s) => s.status === 'available');
  if (!availableSeat) {
    throw new Error(`No available seats found for event "${event.title}". Re-seed the database.`);
  }

  return { event, seat: availableSeat };
}

async function runConcurrencyTest() {
  console.log('================================================================');
  console.log(`  SEATLOCK CONCURRENCY TEST: ${CONCURRENT_REQUESTS} Simultaneous Requests -> 1 Seat`);
  console.log('================================================================');
  console.log(`Target API: ${SERVER_URL}/bookings/hold\n`);

  const healthy = await isServerHealthy();
  if (!healthy) {
    console.error('[Error] Server is not reachable at', `${SERVER_URL}/health`);
    console.error('Start the server first: cd server && npm run seed && npm run dev');
    process.exit(1);
  }

  console.log('[1/3] Fetching target event and an available seat...');
  const { event, seat } = await getTargetEventAndSeat();
  console.log(`      Event: "${event.title}"`);
  console.log(`      Target Seat: ${seat.seatNumber} (ID: ${seat._id})\n`);

  console.log(`[2/3] Creating ${CONCURRENT_REQUESTS} distinct user sessions...`);
  const tokens = await registerTestUsers(CONCURRENT_REQUESTS);
  console.log(`      Created ${tokens.length} authenticated users.\n`);

  console.log(`[3/3] Firing ${CONCURRENT_REQUESTS} simultaneous hold requests at seat ${seat.seatNumber}...`);
  const startTime = Date.now();

  const responses = await Promise.all(
    tokens.map((token) =>
      fetch(`${SERVER_URL}/bookings/hold`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          eventId: event._id,
          seatIds: [seat._id]
        })
      }).then((res) => res.status)
    )
  );

  const durationMs = Date.now() - startTime;
  const succeeded = responses.filter((status) => status === 200).length;
  const conflicted = responses.filter((status) => status === 409).length;
  const unexpected = responses.filter((status) => status !== 200 && status !== 409).length;

  console.log('\n[Concurrency Test Results]');
  console.log('--------------------------------------------------');
  console.log(`Total Requests Sent         : ${CONCURRENT_REQUESTS}`);
  console.log(`Elapsed Time                : ${durationMs} ms`);
  console.log(`HTTP 200 (Hold Acquired)    : ${succeeded}`);
  console.log(`HTTP 409 (Conflict Blocked) : ${conflicted}`);
  console.log(`Unexpected Responses        : ${unexpected}`);
  console.log('--------------------------------------------------');

  if (succeeded !== 1 || conflicted !== CONCURRENT_REQUESTS - 1 || unexpected !== 0) {
    console.error('\nFAILED: Expected exactly 1 success and 499 conflicts with 0 unexpected errors.');
    process.exit(1);
  }

  console.log('\nPASSED: Exactly 1 user secured the seat. Zero double-booking occurred!');
}

runConcurrencyTest().catch((err) => {
  console.error('\n[Concurrency Test Error]', err.message);
  process.exit(1);
});
