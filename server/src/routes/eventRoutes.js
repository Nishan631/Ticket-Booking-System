const express = require('express');
const router = express.Router();
const {
  getEvents,
  getEventById,
  createEvent,
  getEventSeats
} = require('../controllers/eventController');
const { protect, authorize } = require('../middleware/auth');

router.route('/')
  .get(getEvents)
  .post(protect, authorize('organizer', 'admin'), createEvent);

router.route('/:id')
  .get(getEventById);

router.route('/:id/seats')
  .get(getEventSeats);

module.exports = router;
