# SeatLock | Real-Time Ticket & Slot Booking System

> **"I stopped two people from booking the same seat."**  
> A high-concurrency event ticketing platform engineered to eliminate double-booking under extreme traffic spikes. Verified with a **500-request simultaneous load test where exactly 1 succeeds and 499 are safely rejected**.

---

## Architecture Overview

```
                                      +---------------------------------------------+
                                      |          React + Tailwind Frontend          |
                                      |         Interactive SVG Seat Picker         |
                                      +---------------------------------------------+
                                                     |              ^
                            1. Acquire Hold (HTTP)   |              |  Real-Time Seat Colors
                            2. Confirm Booking       |              |  (Socket.io Broadcast)
                                                     v              |
                                      +---------------------------------------------+
                                      |             Node.js / Express               |
                                      |             Application Server              |
                                      +---------------------------------------------+
                                             |                               |
                   +-------------------------+                               +-------------------------+
                   |                                                                                   |
                   v                                                                                   v
+------------------------------------+                                               +------------------------------------+
|         LAYER 1: Redis Cache       |                                               |        LAYER 2 & 3: MongoDB        |
| - Distributed Lock / Atomic Lua    |                                               | - Layer 2: Conditional Update      |
| - 10-Minute Hold Key TTL (600s)    |                                               | - Layer 3: Unique Compound Index   |
| - Non-blocking fast-path reject    |                                               |   { eventId: 1, seatNumber: 1 }   |
+------------------------------------+                                               +------------------------------------+
                   |                                                                                   |
                   +----------------------------------+------------------------------------------------+
                                                      |
                                                      v
                                      +---------------------------------------------+
                                      |          Expiring Hold Sweeper              |
                                      |        (15-Second Cron Background)          |
                                      |  Releases abandoned holds back to 'open'    |
                                      +---------------------------------------------+
```

---

## The Three-Layer Double-Booking Defense

When 500 users attempt to book the exact same seat at the exact same millisecond:

| Layer | Component | Mechanism | Protection Role |
| :--- | :--- | :--- | :--- |
| **Layer 1** | **Redis (Distributed Lock)** | Atomic Lua Script (`ACQUIRE_SEATS_LUA`) with **600-second (10-minute) TTL** | Fast-path eviction. 499 requests fail in memory (<2ms) before reaching the database. |
| **Layer 2** | **MongoDB (Atomic Condition)** | `findOneAndUpdate({ status: 'available', _id: seatId })` | Atomic database transition. Ensures race conditions cannot bypass the cache layer. |
| **Layer 3** | **MongoDB (Engine Guarantee)** | Compound Unique Index: `{ eventId: 1, seatNumber: 1, unique: true }` | Physical storage engine barrier. Physically impossible to record duplicate seat bookings. |

---

## Provable Result: 500-Request Concurrency Test

We test the system using **k6** by unleashing 500 Virtual Users (VUs) simultaneously against one single seat:

```bash
# Run the k6 load test script
k6 run tests/load-test.js
```

Or run the built-in zero-dependency runner:
```bash
node tests/run-concurrency-test.js
```

### Verified Load Test Metrics
```text
✓ double_booking_stampede: 500 iterations completed
✓ successful_bookings......................: 1   (Exactly 1 succeeded)
✓ conflicted_bookings_prevented............: 499 (499 rejected with HTTP 409 Conflict)
✓ duplicate_seats_created..................: 0   (ZERO double-bookings)
```

---

## Key Features

- **Interactive SVG Seating**: Scalable vector graphics seat grid with curved stage, center aisles, and live status coloring:
  - 🔵 **Standard** (₹199)
  - 🟣 **Premium** (₹499)
  - 🟡 **VIP** (₹999)
  - 🟢 **Selected** (Instant visual feedback)
  - 🟠 **Held** (10-Minute Redis lock)
  - 🔴 **Booked** (Sold out)
- **Live WebSocket Sync (Socket.io)**: Seat selections update across all connected attendee screens instantaneously.
- **10-Minute Hold Expiration Worker**: If an attendee abandons checkout, background sweepers automatically return held seats to `available` and broadcast the update.
- **Razorpay Payments**: Test mode integration with cryptographic HMAC SHA-256 signature verification.
- **Digital E-Tickets with QR Code**: Generates secure entrance passes with Base64 QR codes containing cryptographically verifiable booking reference metadata.
- **Email Delivery Service**: Asynchronously emails HTML receipts with attached entrance passes upon booking.
- **Organizer Analytics Dashboard**: Real-time revenue tracking, occupancy rates, and ticket logs.

---

## Tech Stack

- **Frontend**: React 19, Tailwind CSS v4, Lucide Icons, Socket.io-client, Axios, Vite.
- **Backend**: Node.js, Express, MongoDB (Mongoose), Redis (ioredis), Socket.io.
- **Payments & Tickets**: Razorpay (Test Mode), QRCode, Nodemailer.
- **DevOps**: Docker, Docker Compose, GitHub Actions CI/CD.
- **Testing**: k6, Node.js concurrency runner.

---

## Architecture Scaling Strategy

> ### Why Skip Kafka, Eureka, API Gateways, & Kubernetes for Now?
> At moderate campus scale (thousands of attendees per day), building a single solid backend with Redis in-memory locks, atomic database operations, and asynchronous background workers provides maximum reliability, zero distributed consensus lag, and simple debugging.
>
> **When and why we would split into microservices at larger scale (e.g. 1M+ users):**
> 1. **High-Throughput Ingestion (Apache Kafka)**: To queue millions of concurrent purchase intents into an event stream before database writes.
> 2. **Service Decomposition**: Splitting the app into an *Inventory Service* (seat map state), *Payment Service*, and *Notification Service* (BullMQ / RabbitMQ) so slow third-party payment gateways never degrade seat selection performance.
> 3. **API Gateway & Kubernetes**: For centralized rate-limiting, SSL termination, and horizontal pod autoscaling based on incoming traffic surges.

---

## Quickstart & Local Setup

### 1. Prerequisites
- Node.js >= 20
- MongoDB running locally on port `27017`
- Redis running locally on port `6379` (or use Docker)

### 2. Environment Variables
Create `.env` in the `server/` directory:
```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/ticket_booking
REDIS_URL=redis://127.0.0.1:6379
JWT_SECRET=your_jwt_secret_key
CLIENT_URL=http://localhost:5173
```

### 3. Run with Docker Compose (Recommended)
```bash
docker-compose up --build
```
- Client available at: `http://localhost:3000`
- Server API available at: `http://localhost:5000`

### 4. Run Locally
```bash
# Terminal 1: Start Server
cd server
npm install
npm run seed     # Populates sample tech & music events
npm run dev

# Terminal 2: Start Client
cd client
npm install
npm run dev
```

---

## CI/CD Pipeline

The included GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every commit:
1. **Lint & Validation**: Runs Oxlint and dependency resolution.
2. **Frontend Build**: Bundles the Vite production distribution.
3. **Integration & Concurrency Tests**: Launches containerized MongoDB and Redis services to verify that concurrency holds and seed data pass with 0 errors.

---

## License
MIT License. Built for university & local event organizers with zero tolerance for double-booking collisions.
