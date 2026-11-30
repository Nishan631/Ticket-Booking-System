const QRCode = require('qrcode');

/**
 * Generate a Base64 Data URL QR Code encoding the ticket verification metadata
 * @param {Object} ticketData - { bookingReference, eventId, seatNumbers, attendeeEmail }
 * @returns {Promise<string>} Base64 Data URL
 */
const generateTicketQRCode = async (ticketData) => {
  try {
    const payload = JSON.stringify({
      ref: ticketData.bookingReference,
      event: ticketData.eventId,
      seats: ticketData.seatNumbers,
      issuedTo: ticketData.attendeeEmail,
      timestamp: Date.now()
    });

    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'H',
      type: 'image/png',
      margin: 2,
      color: {
        dark: '#0f172a', // Slate 900
        light: '#ffffff'
      },
      width: 250
    });

    return qrDataUrl;
  } catch (err) {
    console.error('[QRCode] Failed to generate QR Code:', err);
    throw err;
  }
};

module.exports = { generateTicketQRCode };
