const crypto = require("crypto");
const nodemailer = require("nodemailer");
const { utrExists, appendRegistration } = require("./_lib/sheets");

const CLOSE_MS = Date.parse("2026-12-22T00:00:00+05:30");
const FEES = {
  "Delegate": 800,
  "Research Scholar": 500,
  "Student Delegate": 400
};
const ACC_FEE = 100;
const VALID_LOCATIONS = new Set(["Inside Cuttack", "Outside Cuttack"]);

// Lightweight per-instance IP rate limit (max 10 submissions per 10 min)
const rateMap = new Map();
function isRateLimited(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const hits = (rateMap.get(ip) || []).filter(t => now - t < windowMs);
  if (hits.length >= 10) return true;
  hits.push(now);
  rateMap.set(ip, hits);
  return false;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function formatIST(date) {
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function buildReceiptEmailHTML(rec) {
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
  rows.push(["Amount Paid", "₹" + rec.amount.toLocaleString("en-IN")]);

  const rowsHtml = rows
    .map(([k, v]) => `<tr><td style="padding:8px 10px;border-bottom:1px solid #d5e2ce;color:#44574a;">${esc(k)}</td><td style="padding:8px 10px;border-bottom:1px solid #d5e2ce;text-align:right;font-weight:600;color:#1d2a1f;">${esc(v)}</td></tr>`)
    .join("");

  return `
  <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:20px;background:#f5f8f3;">
    <div style="background:#ffffff;border:2px solid #1f5a2b;border-radius:12px;padding:20px;">
      <h2 style="margin:0 0 6px;text-align:center;color:#1f5a2b;font-family:Georgia,serif;">Registration Receipt</h2>
      <p style="margin:0 0 16px;text-align:center;color:#44574a;font-size:13px;">
        49th Annual Conference of Orissa Botanical Society &amp; National Seminar · 20–21 Dec 2026<br>
        Department of Botany, Christ College, Kataka
      </p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        ${rowsHtml}
      </table>
      <p style="margin:16px 0 0;font-size:13px;color:#44574a;">
        <b>Payment status:</b> Pending verification by the organizers.<br>
        Please keep this receipt for conference check-in. For queries, contact Mr. Sovan Panda (9437269541) or ccbotany2026@gmail.com.
      </p>
    </div>
  </div>`;
}

async function sendReceiptEmail(rec) {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return false;

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass }
  });

  const orgEmail = process.env.ORG_EMAIL || user;
  await transporter.sendMail({
    from: `"49th OBS Annual Conference" <${user}>`,
    to: rec.email,
    bcc: orgEmail !== rec.email ? orgEmail : undefined,
    replyTo: orgEmail,
    subject: `OBS49 Registration Receipt – ${rec.id} (${rec.category})`,
    html: buildReceiptEmailHTML(rec)
  });
  return true;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  // Server-side deadline check
  if (Date.now() >= CLOSE_MS) {
    return res.status(403).json({ error: "Online registration has closed." });
  }

  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: "Too many submissions. Please try again in a few minutes." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});

    // Honeypot anti-bot field
    if (body.website) {
      return res.status(400).json({ error: "Invalid submission." });
    }

    const category = String(body.category || "").trim();
    const name = String(body.name || "").trim();
    const college = String(body.college || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const phone = String(body.phone || "").replace(/\D/g, "").slice(-10);
    const location = String(body.location || "").trim();
    const accommodation = Boolean(body.accommodation);
    const utr = String(body.utr || "").replace(/\s+/g, "").toUpperCase();

    if (!Object.prototype.hasOwnProperty.call(FEES, category)) {
      return res.status(400).json({ error: "Please select a valid category." });
    }
    if (name.length < 3 || name.length > 120) {
      return res.status(400).json({ error: "Please enter your full name (3–120 characters)." });
    }
    if (college.length < 2 || college.length > 180) {
      return res.status(400).json({ error: "Please enter your college / university." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ error: "Please enter a valid 10-digit Indian mobile number." });
    }

    const isStudent = category === "Student Delegate";
    if (isStudent && !VALID_LOCATIONS.has(location)) {
      return res.status(400).json({ error: "Please select whether you are coming from Inside or Outside Cuttack." });
    }
    if (!/^[A-Z0-9]{10,25}$/.test(utr)) {
      return res.status(400).json({ error: "Please enter a valid UPI Transaction ID / UTR (10–25 alphanumeric characters)." });
    }

    // Check duplicate UTR across all 3 category sheets
    if (await utrExists(utr)) {
      return res.status(409).json({
        error: "This UPI Transaction ID / UTR has already been registered. If this is an error, contact the organizers."
      });
    }

    // Server-side authoritative fee calculation
    const finalAccommodation = isStudent && accommodation;
    const amount = FEES[category] + (finalAccommodation ? ACC_FEE : 0);

    const now = new Date();
    const datePart = now.toISOString().slice(2, 10).replace(/-/g, "");
    const randPart = crypto.randomBytes(3).toString("hex").toUpperCase();
    const id = `OBS49-${datePart}-${randPart}`;

    const rec = {
      id,
      date: formatIST(now),
      name,
      college,
      email,
      phone,
      category,
      location: isStudent ? location : "",
      accommodation: finalAccommodation,
      utr,
      amount
    };

    // Save to the category-specific tab in Google Sheets
    await appendRegistration(rec);

    // Send email receipt (non-blocking failure so registration is never lost)
    let emailSent = false;
    try {
      emailSent = await sendReceiptEmail(rec);
    } catch (mailErr) {
      console.error("Receipt email failed:", mailErr.message);
    }

    return res.status(200).json({
      ok: true,
      emailSent,
      receipt: rec
    });
  } catch (err) {
    console.error("Register error:", err);
    return res.status(500).json({ error: "Server error while saving registration. Please try again." });
  }
};
