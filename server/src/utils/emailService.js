const nodemailer = require('nodemailer');

let transporter = null;

const getTransporter = async () => {
  if (transporter) return transporter;

  // Use configured SMTP credentials or auto-create Ethereal test mailbox
  if (process.env.SMTP_USER && process.env.SMTP_USER !== 'ethereal_user@ethereal.email') {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.ethereal.email',
      port: Number(process.env.SMTP_PORT) || 587,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  } else {
    try {
      const testAccount = await nodemailer.createTestAccount();
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass
        }
      });
      console.log(`[Email] Created Ethereal test inbox: ${testAccount.user}`);
    } catch (err) {
      console.warn('[Email] Warning: could not create test mailbox:', err.message);
    }
  }

  return transporter;
};

/**
 * Send an E-Ticket confirmation email with QR code
 */
const sendTicketConfirmationEmail = async ({ to, attendeeName, event, booking, qrCodeDataUrl }) => {
  try {
    const mailer = await getTransporter();
    if (!mailer) {
      console.log(`[Email] Mailer not configured. Skipping email to ${to}`);
      return { success: false, reason: 'Mailer unconfigured' };
    }

    const seatsList = booking.seats.map((s) => `Seat ${s.seatNumber} (${s.tier})`).join(', ');

    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #f8fafc; border-radius: 16px; overflow: hidden; border: 1px solid #1e293b;">
        <div style="background: linear-gradient(135deg, #6366f1, #a855f7); padding: 24px; text-align: center;">
          <h1 style="margin: 0; color: #ffffff; font-size: 24px;">🎟️ Your E-Ticket is Confirmed!</h1>
          <p style="margin: 8px 0 0; color: #e0e7ff; font-size: 14px;">Booking Reference: <strong>${booking.bookingReference}</strong></p>
        </div>
        
        <div style="padding: 24px;">
          <h2 style="margin-top: 0; color: #ffffff; font-size: 20px;">${event.title}</h2>
          <p style="color: #94a3b8; font-size: 14px; margin: 4px 0 16px;">${event.description || ''}</p>
          
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px;">
            <tr>
              <td style="padding: 8px 0; color: #94a3b8;">📅 Date & Time:</td>
              <td style="padding: 8px 0; color: #ffffff; text-align: right; font-weight: 600;">${new Date(event.eventDate).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8;">📍 Venue:</td>
              <td style="padding: 8px 0; color: #ffffff; text-align: right; font-weight: 600;">${event.venue}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8;">🪑 Reserved Seats:</td>
              <td style="padding: 8px 0; color: #34d399; text-align: right; font-weight: 700;">${seatsList}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; color: #94a3b8;">💳 Total Amount Paid:</td>
              <td style="padding: 8px 0; color: #ffffff; text-align: right; font-weight: 700; font-size: 16px;">₹${booking.totalAmount}</td>
            </tr>
          </table>

          <div style="text-align: center; margin: 24px 0; padding: 20px; background-color: #1e293b; border-radius: 12px;">
            <p style="margin: 0 0 12px; font-size: 12px; color: #94a3b8; text-transform: uppercase; letter-spacing: 1px;">Scan at Entrance Gate</p>
            <img src="${qrCodeDataUrl}" alt="Ticket QR Code" style="width: 180px; height: 180px; border-radius: 8px; border: 4px solid #ffffff; display: inline-block;" />
          </div>

          <p style="font-size: 12px; color: #64748b; text-align: center; margin: 0;">
            Zero-Collision Verified by SeatLock. Show this digital pass or printed QR at the gate.
          </p>
        </div>
      </div>
    `;

    const info = await mailer.sendMail({
      from: process.env.EMAIL_FROM || '"SeatLock" <tickets@seatlock.io>',
      to,
      subject: `Your E-Ticket: ${event.title} [${booking.bookingReference}]`,
      html: htmlContent
    });

    const previewUrl = nodemailer.getTestMessageUrl(info);
    if (previewUrl) {
      console.log(`[Email] E-Ticket email sent! Ethereal preview: ${previewUrl}`);
    }

    return { success: true, messageId: info.messageId, previewUrl };
  } catch (err) {
    console.error('[Email] Failed to send ticket confirmation email:', err.message);
    return { success: false, error: err.message };
  }
};

module.exports = { sendTicketConfirmationEmail };
