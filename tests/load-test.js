import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate } from 'k6/metrics';

/**
 * k6 Concurrency Stress Test:
 * Objective: Fire 500 simultaneous virtual users (VUs) at the exact same seat
 * Provable Result: Exactly 1 request succeeds (HTTP 200/201), and 499 requests are rejected (HTTP 409 Conflict)
 */

export const successfulBookings = new Counter('successful_bookings');
export const conflictedBookings = new Counter('conflicted_bookings_prevented');
export const successRate = new Rate('success_rate');

export const options = {
  scenarios: {
    double_booking_stampede: {
      executor: 'per-vu-iterations',
      vus: 500, // 500 concurrent virtual users
      iterations: 1, // each fires exactly 1 request simultaneously
      maxDuration: '30s'
    }
  },
  thresholds: {
    // Exactly 1 booking must succeed
    'successful_bookings': ['count==1'],
    // 499 requests must be safely rejected with HTTP 409
    'conflicted_bookings_prevented': ['count==499'],
    'http_req_failed': ['rate>0.95'] // Expecting >95% to return 4xx (409 Conflict)
  }
};

const BASE_URL = __ENV.TARGET_URL || 'http://localhost:5000/api';
const EVENT_ID = __ENV.EVENT_ID || '6748a123456789abcdef0001';
const TARGET_SEAT_ID = __ENV.SEAT_ID || '6748a123456789abcdef0002';
const AUTH_TOKEN = __ENV.AUTH_TOKEN || 'test_jwt_bearer_token';

export default function () {
  const vuId = __VU;
  
  const payload = JSON.stringify({
    eventId: EVENT_ID,
    seatIds: [TARGET_SEAT_ID]
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${AUTH_TOKEN}`,
      'X-VU-ID': `${vuId}`
    }
  };

  // Attempt to acquire hold simultaneously
  const res = http.post(`${BASE_URL}/bookings/hold`, payload, params);

  if (res.status === 200) {
    successfulBookings.add(1);
    successRate.add(1);
    console.log(`[k6 PASS] VU ${vuId} successfully locked the seat!`);
  } else if (res.status === 409) {
    conflictedBookings.add(1);
    successRate.add(0);
  } else {
    console.warn(`[k6 UNEXPECTED] VU ${vuId} received HTTP status: ${res.status} Body: ${res.body}`);
  }

  check(res, {
    'status is 200 (Success) or 409 (Double-Booking Prevented)': (r) => r.status === 200 || r.status === 409
  });
}
