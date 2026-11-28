const mongoose = require('mongoose');

// Sub-schema for seat definition
const seatTierSchema = new mongoose.Schema(
  {
    tierName: { type: String, required: true }, // e.g., VIP, Premium, Standard
    price: { type: Number, required: true, min: 0 },
    color: { type: String, default: '#3b82f6' }
  },
  { _id: false }
);

const eventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Event title is required'],
      trim: true
    },
    description: {
      type: String,
      default: ''
    },
    venue: {
      type: String,
      required: [true, 'Venue is required']
    },
    eventDate: {
      type: Date,
      required: [true, 'Event date and time is required']
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    category: {
      type: String,
      enum: ['Tech', 'Music', 'Sports', 'Conference', 'Workshop', 'Cultural'],
      default: 'Tech'
    },
    bannerUrl: {
      type: String,
      default: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=80'
    },
    layoutConfig: {
      rows: { type: Number, required: true, default: 8 },
      cols: { type: Number, required: true, default: 12 },
      tiers: [seatTierSchema]
    },
    totalSeats: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['draft', 'published', 'completed', 'cancelled'],
      default: 'published'
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Event', eventSchema);
