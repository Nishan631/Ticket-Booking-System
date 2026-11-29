const express = require('express');
const router = express.Router();
const {
  holdSeats,
  releaseSeats,
  confirmBooking,
  getMyBookings
} = require('../controllers/bookingController');
const { protect } = require('../middleware/auth');

router.post('/hold', protect, holdSeats);
router.post('/release', protect, releaseSeats);
router.post('/confirm', protect, confirmBooking);
router.get('/my-bookings', protect, getMyBookings);

module.exports = router;
