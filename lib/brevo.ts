/**
 * Minimal Brevo (formerly Sendinblue) transactional email client. Brevo's
 * REST API needs nothing but a plain fetch + API key — no SDK dependency
 * required, matching how the rest of this project prefers small
 * hand-rolled clients (see lib/qrcode.ts, lib/firebase-admin.ts) over
 * heavier libraries.
 *
 * Requires BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME env vars —
 * see .env.example.
 */

type EmailAttachment = {
  name: string;
  content: string; // base64-encoded
};

type SendEmailArgs = {
  to: { email: string; name?: string };
  subject: string;
  html: string;
  attachments?: EmailAttachment[];
};

export async function sendTransactionalEmail({ to, subject, html, attachments }: SendEmailArgs): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  const senderName = process.env.BREVO_SENDER_NAME || "UNLISTEDD";

  if (!apiKey || !senderEmail) {
    throw new Error("BREVO_API_KEY / BREVO_SENDER_EMAIL are not configured.");
  }

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "api-key": apiKey,
    },
    body: JSON.stringify({
      sender: { email: senderEmail, name: senderName },
      to: [to],
      subject,
      htmlContent: html,
      ...(attachments?.length ? { attachment: attachments } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Brevo send failed (${res.status}): ${body}`);
  }
}

/** The "your registration was approved, here's your ticket" email — sent
 *  the moment an admin or assigned staff member approves a PENDING
 *  registration. Mirrors the ticket-stub design shown on the participant's
 *  own success page (app/campaign/[code]/event/success/page.tsx) — event
 *  image + details up top, QR + check-in code below a dashed divider, an
 *  entry note, and a total-amount line — but built with a table layout and
 *  inline styles throughout rather than flexbox/grid, since Outlook and
 *  several mobile mail clients don't reliably support either. The QR is
 *  embedded as a data URI (renders even where remote images are blocked)
 *  and also attached as a plain file for anyone who wants to save it. */
export async function sendRegistrationApprovedEmail(args: {
  toEmail: string;
  fullName: string;
  campaignName: string;
  campaignCode: string;
  organizerName?: string | null;
  imageUrl?: string | null;
  venue?: string | null;
  startDate?: Date | null;
  isPaid: boolean;
  priceAmount?: number | null;
  uniqueCode: string;
  qrPngBuffer: Buffer;
}): Promise<void> {
  const {
    toEmail,
    fullName,
    campaignName,
    campaignCode,
    organizerName,
    imageUrl,
    venue,
    startDate,
    isPaid,
    priceAmount,
    uniqueCode,
    qrPngBuffer,
  } = args;
  // Embedded directly as a data URI rather than a cid reference — simpler
  // and renders reliably without depending on Brevo's inline-attachment
  // support; it's also attached as a plain file below for anyone who wants
  // to save it separately.
  const qrDataUri = `data:image/png;base64,${qrPngBuffer.toString("base64")}`;
  const priceLabel = isPaid ? `₹${priceAmount ?? "—"} Entry` : "Free Entry";
  const totalLabel = isPaid ? `₹${(priceAmount ?? 0).toFixed(2)}` : "₹0.00";
  const dateLabel = startDate
    ? startDate.toLocaleString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : null;
  const bookingId = `${campaignCode}-${uniqueCode}`;

  const detailRow = (label: string) =>
    `<tr><td style="padding: 3px 0; font-size: 13px; color: #333D58;">${escapeHtml(label)}</td></tr>`;

  const html = `
  <div style="font-family: Arial, Helvetica, sans-serif; background: #F6F0E9; padding: 24px 12px;">
    <table role="presentation" width="100%" style="max-width: 480px; margin: 0 auto; border-collapse: collapse;">
      <tr><td style="text-align: center; padding-bottom: 16px; font-size: 15px; font-weight: 700; color: #2A0C16;">Your Ticket</td></tr>
      <tr>
        <td style="background: #ffffff; border-radius: 20px; overflow: hidden;">
          <table role="presentation" width="100%" style="border-collapse: collapse;">
            <tr>
              <td style="padding: 20px 20px 0 20px;">
                <p style="margin: 0; font-size: 12px; color: #4C5670;">Hi ${escapeHtml(fullName)}, you're approved!</p>
              </td>
            </tr>
            <tr>
              <td style="padding: 12px 20px;">
                <table role="presentation" width="100%" style="border-collapse: collapse;">
                  <tr>
                    ${
                      imageUrl
                        ? `<td width="88" style="vertical-align: top; padding-right: 14px;">
                            <img src="${imageUrl}" alt="" width="88" height="88" style="border-radius: 14px; object-fit: cover; display: block;" />
                          </td>`
                        : ""
                    }
                    <td style="vertical-align: top;">
                      <p style="margin: 0; font-size: 17px; font-weight: 700; color: #2A0C16;">${escapeHtml(campaignName)}</p>
                      ${organizerName ? `<p style="margin: 2px 0 8px 0; font-size: 13px; color: #4C5670;">Presented by <span style="color: #521B2D; font-weight: 600;">${escapeHtml(organizerName)}</span></p>` : `<div style="height:8px;"></div>`}
                      <table role="presentation" style="border-collapse: collapse;">
                        ${dateLabel ? detailRow(dateLabel) : ""}
                        ${venue ? detailRow(venue) : ""}
                        ${detailRow(priceLabel)}
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding: 0 20px;">
                <div style="border-top: 2px dashed #E2E5EC; margin: 8px 0;"></div>
              </td>
            </tr>
            <tr>
              <td style="padding: 4px 20px 20px 20px;">
                <table role="presentation" width="100%" style="border-collapse: collapse;">
                  <tr>
                    <td width="140" style="vertical-align: top;">
                      <img src="${qrDataUri}" alt="Your check-in QR code" width="128" height="128" style="border-radius: 12px; border: 1px solid #E2E5EC;" />
                    </td>
                    <td style="vertical-align: top; padding-left: 8px;">
                      <p style="margin: 0; font-size: 11px; color: #4C5670;">1 Ticket</p>
                      <p style="margin: 4px 0 0 0; font-size: 20px; font-weight: 700; letter-spacing: 2px; color: #2A0C16;">${escapeHtml(uniqueCode)}</p>
                      <p style="margin: 2px 0 0 0; font-size: 12px; color: #4C5670;">General Admission</p>
                      <p style="margin: 8px 0 0 0; font-size: 11px; font-weight: 700; color: #333D58;">BOOKING ID: ${escapeHtml(bookingId)}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="background: rgba(240,113,63,0.1); padding: 10px 20px; font-size: 11px; color: #333D58;">
                Present this QR code — or the code above — at the door. This ticket can only be used once.
              </td>
            </tr>
            <tr>
              <td style="border-top: 1px solid #E2E5EC; padding: 14px 20px;">
                <table role="presentation" width="100%" style="border-collapse: collapse;">
                  <tr>
                    <td style="font-size: 14px; font-weight: 700; color: #2A0C16;">Total Amount</td>
                    <td style="text-align: right; font-size: 16px; font-weight: 700; color: #2A0C16;">${totalLabel}</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </div>
  `;

  await sendTransactionalEmail({
    to: { email: toEmail, name: fullName },
    subject: `You're approved for ${campaignName} — here's your ticket`,
    html,
    attachments: [
      {
        name: "qrcode.png",
        content: qrPngBuffer.toString("base64"),
      },
    ],
  });
}

function rupeesLabel(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Shared shell for the two small transactional emails below — same
 *  brand palette (#F6F0E9 page background, #2A0C16 ink, #521B2D accent)
 *  as sendRegistrationApprovedEmail's ticket-stub email above, just a
 *  plain status card instead of a QR ticket stub. Table layout + inline
 *  styles throughout for the same Outlook/mobile-mail-client reasons. */
function statusCardHtml(args: { heading: string; bodyHtml: string; footerNote?: string }): string {
  return `
  <div style="font-family: Arial, Helvetica, sans-serif; background: #F6F0E9; padding: 24px 12px;">
    <table role="presentation" width="100%" style="max-width: 480px; margin: 0 auto; border-collapse: collapse;">
      <tr>
        <td style="background: #ffffff; border-radius: 20px; overflow: hidden;">
          <table role="presentation" width="100%" style="border-collapse: collapse;">
            <tr>
              <td style="padding: 24px 20px 8px 20px;">
                <p style="margin: 0; font-size: 17px; font-weight: 700; color: #2A0C16;">${escapeHtml(args.heading)}</p>
              </td>
            </tr>
            <tr>
              <td style="padding: 8px 20px 20px 20px; font-size: 13px; line-height: 1.6; color: #333D58;">
                ${args.bodyHtml}
              </td>
            </tr>
            ${
              args.footerNote
                ? `<tr><td style="background: rgba(240,113,63,0.1); padding: 12px 20px; font-size: 11px; color: #333D58;">${escapeHtml(args.footerNote)}</td></tr>`
                : ""
            }
          </table>
        </td>
      </tr>
    </table>
  </div>
  `;
}

/** Sent from lib/refunds.ts#cancelOrder once a customer's (or admin's)
 *  cancellation commits — spec section 29's "Your ticket has been
 *  cancelled. Refund of ₹X has been initiated." Best-effort, same
 *  try/catch-swallowed convention as every other notification send in
 *  this codebase (see lib/tickets.ts#finalizePaidOrder's SMS/WhatsApp
 *  sends) — only fires when the order has an email on file, which isn't
 *  guaranteed (checkout only requires a mobile number). */
export async function sendBookingCancelledEmail(args: {
  toEmail: string;
  buyerName: string;
  campaignName: string;
  refundStatus: "NOT_APPLICABLE" | "INITIATED" | "PROCESSING" | "FAILED";
  refundAmountPaise: number;
}): Promise<void> {
  const refundLine =
    args.refundStatus === "NOT_APPLICABLE"
      ? "This booking was free, so there's nothing to refund."
      : args.refundStatus === "FAILED"
        ? `A refund of ${rupeesLabel(args.refundAmountPaise)} is being processed — our team has been notified of a delay and will follow up.`
        : `A refund of ${rupeesLabel(args.refundAmountPaise)} has been initiated to your original payment method.`;

  const html = statusCardHtml({
    heading: "Your ticket has been cancelled",
    bodyHtml: `<p style="margin:0 0 10px 0;">Hi ${escapeHtml(args.buyerName)}, your booking for <strong>${escapeHtml(args.campaignName)}</strong> has been cancelled.</p><p style="margin:0;">${escapeHtml(refundLine)}</p>`,
  });

  await sendTransactionalEmail({
    to: { email: args.toEmail, name: args.buyerName },
    subject: `Your ticket for ${args.campaignName} has been cancelled`,
    html,
  });
}

/** Sent from the Razorpay webhook (app/api/webhooks/razorpay/route.ts)
 *  once a Refund row actually settles (`refund.processed`) — spec section
 *  29's "Refund Completed" message. This is the money-back moment, not
 *  the moment the refund API call was made (see lib/refunds.ts's Refund
 *  state machine doc comment for why those are deliberately different
 *  points in time). */
export async function sendRefundCompletedEmail(args: {
  toEmail: string;
  buyerName: string;
  campaignName: string;
  refundAmountPaise: number;
}): Promise<void> {
  const html = statusCardHtml({
    heading: "Your refund has been processed",
    bodyHtml: `<p style="margin:0;">Hi ${escapeHtml(args.buyerName)}, your refund of <strong>${rupeesLabel(args.refundAmountPaise)}</strong> for ${escapeHtml(args.campaignName)} has been successfully processed to your original payment method.</p>`,
  });

  await sendTransactionalEmail({
    to: { email: args.toEmail, name: args.buyerName },
    subject: `Your refund for ${args.campaignName} has been processed`,
    html,
  });
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
