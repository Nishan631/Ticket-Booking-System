const express = require('express');
const http = require('http');
const cors = require('cors');
const dotenv = require('dotenv');
const { Server } = require('socket.io');

dotenv.config();

const connectDB = require('./config/db');
const redisClient = require('./config/redis');
const { startWorkers, stopWorkers } = require('./workers/bookingWorkers');

// Initialize database
connectDB();

const app = express();
const server = http.createServer(app);

// Initialize Socket.io
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
  }
});

// Attach socket.io to req for use in controllers
app.use((req, res, next) => {
  req.io = io;
  next();
});

// Body parser & CORS
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({
  origin: process.env.CLIENT_URL || '*',
  credentials: true
}));

// Basic health check route
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date(),
    redis: redisClient && redisClient.status === 'ready' ? 'connected' : 'disconnected'
  });
});

// Mount Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/events', require('./routes/eventRoutes'));
app.use('/api/bookings', require('./routes/bookingRoutes'));

// Start BullMQ async workers (or fallback sweeper if Redis is unavailable)
let workersStarted = false;
const initWorkersOnce = () => {
  if (workersStarted) return;
  workersStarted = true;
  startWorkers(io);
};

if (redisClient && redisClient.status === 'ready') {
  initWorkersOnce();
} else if (redisClient) {
  redisClient.once('ready', initWorkersOnce);
  setTimeout(initWorkersOnce, 2000);
} else {
  initWorkersOnce();
}

// Socket.io Realtime Events
io.on('connection', (socket) => {
  console.log(`[Socket.io] Client connected: ${socket.id}`);

  // Join event-specific room for real-time seat sync
  socket.on('join_event', (eventId) => {
    socket.join(`event_${eventId}`);
    console.log(`[Socket.io] Client ${socket.id} joined event_${eventId}`);
  });

  socket.on('leave_event', (eventId) => {
    socket.leave(`event_${eventId}`);
    console.log(`[Socket.io] Client ${socket.id} left event_${eventId}`);
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.io] Client disconnected: ${socket.id}`);
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled Server Error:', err.stack);
  res.status(500).json({
    success: false,
    message: err.message || 'Server Internal Error'
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`[Server] Running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});

const shutdown = async () => {
  await stopWorkers();
  server.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
