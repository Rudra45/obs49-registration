const { getAllRegistrations } = require("./_lib/sheets");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const query = String(body.query || "").replace(/\s+/g, "").toUpperCase();
    const phone = String(body.phone || "").replace(/\D/g, "").slice(-10);

    if (!query || phone.length !== 10) {
      return res.status(400).json({ error: "Please enter your Receipt No. (or UTR) and 10-digit phone number." });
    }

    const { all } = await getAllRegistrations();
    const rec = all.find(
      r => r.phone === phone && (r.id.toUpperCase() === query || r.utr.toUpperCase() === query)
    );

    if (!rec) {
      return res.status(404).json({ error: "No matching registration found. Please check your Receipt No./UTR and phone number." });
    }

    const isConfirmed = rec.status.toLowerCase().startsWith("confirmed");
    return res.status(200).json({
      ok: true,
      confirmed: isConfirmed,
      receipt: rec
    });
  } catch (err) {
    console.error("Receipt lookup error:", err);
    return res.status(500).json({ error: "Could not check registration status. Please try again." });
  }
};
