const crypto = require("crypto");
const { utrExists, appendRegistration } = require("./_lib/sheets");
const { sendReceiptEmail } = require("./_lib/mailer");

const CLOSE_MS = Date.parse("2026-12-22T00:00:00+05:30");
const FEES = {
  "Delegate": 800,
  "Research Scholar": 500,
  "Student Delegate": 400
};
const ACC_FEE = 100;
const VALID_LOCATIONS = new Set(["Inside Cuttack", "Outside Cuttack"]);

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

function formatIST(date) {
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short"
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  if (Date.now() >= CLOSE_MS) {
    return res.status(403).json({ error: "Online registration has closed." });
  }

  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: "Too many submissions. Please try again in a few minutes." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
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

    if (await utrExists(utr)) {
      return res.status(409).json({
        error: "This UPI Transaction ID / UTR has already been registered. If this is an error, contact the organizers."
      });
    }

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
      amount,
      status: "Pending Verification"
    };

    await appendRegistration(rec);

    let emailSent = false;
    try {
      emailSent = await sendReceiptEmail(rec, false);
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
