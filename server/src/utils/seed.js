const mongoose = require('mongoose');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');

dotenv.config();

const User = require('../models/User');
const Event = require('../models/Event');
const Seat = require('../models/Seat');
const { generateSeatsForEvent } = require('../controllers/eventController');

const seedData = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ticket_booking';
    await mongoose.connect(mongoUri);
    console.log('[Seed] Connected to MongoDB');

    // Clean existing collection data
    await User.deleteMany({});
    await Event.deleteMany({});
    await Seat.deleteMany({});
    console.log('[Seed] Cleared existing Users, Events, and Seats');

    // Create organizer & normal user
    const organizerPassword = await bcrypt.hash('organizer123', 10);
    const userPassword = await bcrypt.hash('user123', 10);

    const organizer = await User.create({
      name: 'Event Horizon Organizers',
      email: 'organizer@campus.edu',
      password: organizerPassword,
      role: 'organizer'
    });

    const studentUser = await User.create({
      name: 'Nishant Student',
      email: 'student@campus.edu',
      password: userPassword,
      role: 'user'
    });

    console.log('[Seed] Created default organizer and student user');

    // Create Sample Events
    const eventsToCreate = [
      {
        title: 'TechNexus Annual Hackathon & Keynote 2026',
        description: 'The premier university technology summit with keynote speakers from top AI labs, project showcases, and developer networking.',
        venue: 'Grand Auditorium, Tech Block B',
        eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
        category: 'Tech',
        bannerUrl: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=80',
        organizer: organizer._id,
        layoutConfig: {
          rows: 6,
          cols: 10,
          tiers: [
            { tierName: 'VIP', price: 999, color: '#f59e0b' },
            { tierName: 'Premium', price: 499, color: '#8b5cf6' },
            { tierName: 'Standard', price: 199, color: '#3b82f6' }
          ]
        },
        totalSeats: 60,
        status: 'published'
      },
      {
        title: 'Campus Sonic Waves: Indie Music Night',
        description: 'An electrifying live concert featuring underground indie bands, acoustic sets, and dazzling stage lighting.',
        venue: 'Open Air Amphitheatre',
        eventDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        category: 'Music',
        bannerUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=1200&q=80',
        organizer: organizer._id,
        layoutConfig: {
          rows: 5,
          cols: 8,
          tiers: [
            { tierName: 'VIP Front Row', price: 799, color: '#f59e0b' },
            { tierName: 'Standard', price: 299, color: '#3b82f6' }
          ]
        },
        totalSeats: 40,
        status: 'published'
      }
    ];

    for (const eventData of eventsToCreate) {
      const createdEvent = await Event.create(eventData);
      await generateSeatsForEvent(
        createdEvent._id,
        eventData.layoutConfig.rows,
        eventData.layoutConfig.cols,
        eventData.layoutConfig.tiers
      );
      console.log(`[Seed] Created event "${createdEvent.title}" with ${eventData.totalSeats} seats`);
    }

    console.log('[Seed] Seeding completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('[Seed] Error during seeding:', error);
    process.exit(1);
  }
};

seedData();
