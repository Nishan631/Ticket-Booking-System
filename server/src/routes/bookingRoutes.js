const express = require('express');
const router = express.Router();
const {
  holdSeats,
  releaseSeats,
  createPaymentOrder,
  confirmBooking,
  getMyBookings,
  getOrganizerAnalytics,
  handleRazorpayWebhook
} = require('../controllers/bookingController');
const { protect, authorize } = require('../middleware/auth');

router.post('/hold', protect, holdSeats);
router.post('/release', protect, releaseSeats);
router.post('/create-payment-order', protect, createPaymentOrder);
router.post('/confirm', protect, confirmBooking);
router.post('/webhook/razorpay', handleRazorpayWebhook);
router.get('/my-bookings', protect, getMyBookings);
router.get('/organizer/analytics', protect, authorize('organizer', 'admin'), getOrganizerAnalytics);

module.exports = router;
