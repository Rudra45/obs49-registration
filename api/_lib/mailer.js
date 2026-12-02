const nodemailer = require("nodemailer");

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

const VENUE_HTML = `
  <div style="margin-top:16px;padding:12px 14px;background:#eef5eb;border-left:4px solid #1f5a2b;border-radius:6px;font-size:13px;color:#1d2a1f;">
    <div style="font-weight:700;color:#1f5a2b;margin-bottom:4px;">Conference &amp; Venue Details</div>
    <div><b>Event:</b> 49th Annual Conference of Orissa Botanical Society &amp; National Conference on Sustainable Development of Biodiversity in Odisha and its Prospects</div>
    <div><b>Dates:</b> 20th–21st December, 2026</div>
    <div><b>Venue:</b> Department of Botany, Christ College, Kataka (Cuttack – 753008, Odisha)</div>
    <div><b>Contact:</b> Mr. Sovan Panda, Organising Secretary · 9437269541 · ccbotany2026@gmail.com</div>
  </div>
`;

function buildReceiptEmailHTML(rec, isConfirmed) {
  const rows = [
    ["Receipt No.", rec.id],
    ["Date (IST)", rec.date],
    ["Full Name", rec.name],
    ["College / University", rec.college],
    ["Email", rec.email],
    ["Phone", rec.phone],
    ["Category", rec.category]
  ];
  if (rec.category === "Student Delegate") {
    rows.push(["Coming From", rec.location]);
    rows.push(["Accommodation", rec.accommodation ? "Yes (₹100)" : "No"]);
  }
  rows.push(["UPI Transaction ID / UTR", rec.utr]);
  rows.push(["Amount Paid", "₹" + Number(rec.amount || 0).toLocaleString("en-IN")]);
  rows.push(["Payment Status", isConfirmed ? (rec.status || "Confirmed") : "Pending Verification"]);

  const rowsHtml = rows
    .map(([k, v]) => `<tr><td style="padding:8px 10px;border-bottom:1px solid #d5e2ce;color:#44574a;">${esc(k)}</td><td style="padding:8px 10px;border-bottom:1px solid #d5e2ce;text-align:right;font-weight:600;color:#1d2a1f;">${esc(v)}</td></tr>`)
    .join("");

  const badge = isConfirmed
    ? `<div style="text-align:center;margin:0 0 12px;"><span style="display:inline-block;background:#1f5a2b;color:#ffffff;padding:5px 14px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.5px;">✓ PAYMENT VERIFIED &amp; CONFIRMED</span></div>`
    : `<div style="text-align:center;margin:0 0 12px;"><span style="display:inline-block;background:#fff3cd;color:#7a5200;padding:5px 14px;border-radius:999px;font-size:12px;font-weight:700;">PENDING VERIFICATION</span></div>`;

  const title = isConfirmed ? "Final Registration Receipt" : "Provisional Registration Receipt";
  const footerNote = isConfirmed
    ? "Your payment has been verified and your registration is <b>CONFIRMED</b>. Please present this receipt (printed or digital) at the registration desk."
    : "Your details have been received. Once the organizers verify your UPI payment, you will receive a <b>Final Confirmation Email</b> and can also download your confirmed receipt from the registration portal.";

  return `
  <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:620px;margin:0 auto;padding:20px;background:#f5f8f3;">
    <div style="background:#ffffff;border:2px solid #1f5a2b;border-radius:12px;padding:22px;">
      <h2 style="margin:0 0 6px;text-align:center;color:#1f5a2b;font-family:Georgia,serif;">${title}</h2>
      <p style="margin:0 0 12px;text-align:center;color:#44574a;font-size:13px;">
        49th Annual Conference of Orissa Botanical Society &amp; National Seminar · 20–21 Dec 2026<br>
        Department of Botany, Christ College, Kataka
      </p>
      ${badge}
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        ${rowsHtml}
      </table>
      ${VENUE_HTML}
      <p style="margin:14px 0 0;font-size:13px;color:#44574a;">${footerNote}</p>
    </div>
  </div>`;
}

async function sendReceiptEmail(rec, isConfirmed = false) {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return false;

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass }
  });

  const orgEmail = process.env.ORG_EMAIL || user;
  const subject = isConfirmed
    ? `Payment Confirmed & Venue Details – 49th OBS Conference (${rec.id})`
    : `OBS49 Registration Received – ${rec.id} (${rec.category})`;

  await transporter.sendMail({
    from: `"49th OBS Annual Conference" <${user}>`,
    to: rec.email,
    bcc: orgEmail !== rec.email ? orgEmail : undefined,
    replyTo: orgEmail,
    subject,
    html: buildReceiptEmailHTML(rec, isConfirmed)
  });
  return true;
}

module.exports = { sendReceiptEmail };
