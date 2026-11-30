const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true
    },
    seats: [
      {
        seatId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Seat',
          required: true
        },
        seatNumber: {
          type: String,
          required: true
        },
        price: {
          type: Number,
          required: true
        },
        tier: {
          type: String,
          default: 'Standard'
        }
      }
    ],
    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled', 'refunded'],
      default: 'pending',
      index: true
    },
    // Payment references (prepared for Part 3)
    paymentDetails: {
      razorpayOrderId: { type: String, default: null },
      razorpayPaymentId: { type: String, default: null },
      razorpaySignature: { type: String, default: null },
      paidAt: { type: Date, default: null }
    },
    bookingReference: {
      type: String,
      unique: true,
      required: true
    },
    qrCodeDataUrl: {
      type: String,
      default: null
    },
    // Hold expiration reference
    expiresAt: {
      type: Date,
      index: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Booking', bookingSchema);
