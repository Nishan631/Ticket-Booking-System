const mongoose = require('mongoose');

const seatSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true
    },
    seatNumber: {
      type: String, // e.g. A1, A2, B1
      required: true
    },
    row: {
      type: String, // e.g. 'A'
      required: true
    },
    col: {
      type: Number, // e.g. 1
      required: true
    },
    tier: {
      type: String,
      default: 'Standard'
    },
    price: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['available', 'held', 'booked'],
      default: 'available',
      index: true
    },
    // If held or booked
    heldBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    heldUntil: {
      type: Date,
      default: null
    },
    bookedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null
    }
  },
  { timestamps: true }
);

// LAYER 3: Strict Unique Compound Index to prevent any duplicate seat record per event
seatSchema.index({ eventId: 1, seatNumber: 1 }, { unique: true });

module.exports = mongoose.model('Seat', seatSchema);
