const crypto = require("crypto");
const { getAllRegistrations, updateRegistrationStatus } = require("./_lib/sheets");
const { sendReceiptEmail } = require("./_lib/mailer");

function isAuthorized(req) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return false;
  const a = Buffer.from(token, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

  if (!isAuthorized(req)) {
    return res.status(401).json({ error: "Unauthorized. Invalid admin password." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const id = String(body.id || "").trim().toUpperCase();
    if (!id) {
      return res.status(400).json({ error: "Receipt ID is required." });
    }

    const { all } = await getAllRegistrations();
    const rec = all.find(r => r.id.toUpperCase() === id);
    if (!rec) {
      return res.status(404).json({ error: "Registration not found." });
    }

    const verifiedStatus = `Confirmed (${formatIST(new Date())})`;
    await updateRegistrationStatus(rec.category, rec.rowNumber, verifiedStatus);
    rec.status = verifiedStatus;

    let emailSent = false;
    try {
      emailSent = await sendReceiptEmail(rec, true);
    } catch (mailErr) {
      console.error("Confirmation email failed:", mailErr.message);
    }

    return res.status(200).json({
      ok: true,
      emailSent,
      status: verifiedStatus,
      receipt: rec
    });
  } catch (err) {
    console.error("Approve error:", err);
    return res.status(500).json({ error: "Failed to approve registration." });
  }
};
