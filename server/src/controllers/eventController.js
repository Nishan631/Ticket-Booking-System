const Event = require('../models/Event');
const Seat = require('../models/Seat');

// Helper to generate seat documents for an event
const generateSeatsForEvent = async (eventId, rowsCount, colsCount, tiers = []) => {
  const seats = [];
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  // Fallback default tiers
  const defaultTiers = [
    { tierName: 'VIP', price: 1000, color: '#f59e0b' },
    { tierName: 'Premium', price: 500, color: '#8b5cf6' },
    { tierName: 'Standard', price: 250, color: '#3b82f6' }
  ];

  const activeTiers = tiers && tiers.length > 0 ? tiers : defaultTiers;

  for (let r = 0; r < rowsCount; r++) {
    const rowChar = alphabet[r] || `R${r + 1}`;
    
    // Determine tier based on row percentage
    let tierObj;
    if (r < Math.max(1, Math.floor(rowsCount * 0.25))) {
      tierObj = activeTiers[0] || defaultTiers[0];
    } else if (r < Math.floor(rowsCount * 0.6)) {
      tierObj = activeTiers[1] || defaultTiers[1];
    } else {
      tierObj = activeTiers[activeTiers.length - 1] || defaultTiers[2];
    }

    for (let c = 1; c <= colsCount; c++) {
      seats.push({
        eventId,
        seatNumber: `${rowChar}${c}`,
        row: rowChar,
        col: c,
        tier: tierObj.tierName,
        price: tierObj.price,
        status: 'available'
      });
    }
  }

  return Seat.insertMany(seats);
};

// @desc    Get all events
// @route   GET /api/events
// @access  Public
const getEvents = async (req, res) => {
  try {
    const { category, search } = req.query;
    let query = { status: 'published' };

    if (category) {
      query.category = category;
    }

    if (search) {
      query.title = { $regex: search, $options: 'i' };
    }

    const events = await Event.find(query)
      .populate('organizer', 'name email')
      .sort({ eventDate: 1 });

    res.json({
      success: true,
      count: events.length,
      data: events
    });
  } catch (error) {
    console.error('Get events error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get single event by ID
// @route   GET /api/events/:id
// @access  Public
const getEventById = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id).populate('organizer', 'name email');
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    res.json({
      success: true,
      data: event
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create new event and generate its layout seats
// @route   POST /api/events
// @access  Private (Organizer/Admin)
const createEvent = async (req, res) => {
  try {
    const {
      title,
      description,
      venue,
      eventDate,
      category,
      bannerUrl,
      layoutConfig
    } = req.body;

    const rows = (layoutConfig && layoutConfig.rows) ? Number(layoutConfig.rows) : 6;
    const cols = (layoutConfig && layoutConfig.cols) ? Number(layoutConfig.cols) : 10;
    const tiers = (layoutConfig && layoutConfig.tiers) ? layoutConfig.tiers : [];
    const totalSeats = rows * cols;

    const event = await Event.create({
      title,
      description,
      venue,
      eventDate,
      category: category || 'Tech',
      bannerUrl: bannerUrl || undefined,
      organizer: req.user._id,
      layoutConfig: { rows, cols, tiers },
      totalSeats
    });

    // Auto-generate seat documents for this event
    await generateSeatsForEvent(event._id, rows, cols, tiers);

    res.status(201).json({
      success: true,
      message: 'Event created and seats successfully generated',
      data: event
    });
  } catch (error) {
    console.error('Create event error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get all seats for an event
// @route   GET /api/events/:id/seats
// @access  Public
const getEventSeats = async (req, res) => {
  try {
    const { id } = req.params;
    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    // Return seats sorted by row and column
    const seats = await Seat.find({ eventId: id }).sort({ row: 1, col: 1 });

    res.json({
      success: true,
      count: seats.length,
      layoutConfig: event.layoutConfig,
      data: seats
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getEvents,
  getEventById,
  createEvent,
  getEventSeats,
  generateSeatsForEvent
};
