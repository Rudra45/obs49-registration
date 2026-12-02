const crypto = require("crypto");
const ExcelJS = require("exceljs");
const { CATEGORIES, HEADERS, getAllRegistrations } = require("./_lib/sheets");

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

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  if (!isAuthorized(req)) {
    return res.status(401).json({ error: "Unauthorized. Invalid admin password." });
  }

  try {
    const { byCategory, all } = await getAllRegistrations();
    const format = (req.query.format || "json").toLowerCase();

    if (format === "json") {
      return res.status(200).json({
        ok: true,
        counts: {
          "Delegate": byCategory["Delegate"].length,
          "Research Scholar": byCategory["Research Scholar"].length,
          "Student Delegate": byCategory["Student Delegate"].length,
          total: all.length
        },
        totalAmount: all.reduce((s, r) => s + (r.amount || 0), 0),
        byCategory,
        all
      });
    }

    if (format === "xlsx") {
      const wb = new ExcelJS.Workbook();
      wb.creator = "49th OBS Annual Conference";
      wb.created = new Date();

      // 1. Summary Sheet
      const sumWs = wb.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 1 }] });
      sumWs.columns = [
        { header: "Category", key: "cat", width: 24 },
        { header: "Total Registrations", key: "count", width: 22 },
        { header: "Total Amount (INR)", key: "amount", width: 22 }
      ];
      const sumHeader = sumWs.getRow(1);
      sumHeader.font = { bold: true, color: { argb: "FFFFFFFF" } };
      sumHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F5A2B" } };

      let grandCount = 0;
      let grandAmt = 0;
      for (const cat of CATEGORIES) {
        const list = byCategory[cat];
        const amt = list.reduce((s, r) => s + (r.amount || 0), 0);
        grandCount += list.length;
        grandAmt += amt;
        sumWs.addRow({ cat, count: list.length, amount: amt });
      }
      const totalRow = sumWs.addRow({ cat: "TOTAL", count: grandCount, amount: grandAmt });
      totalRow.font = { bold: true };
      sumWs.getColumn("amount").numFmt = '"₹"#,##0';

      // 2. Three Separated Category Sheets
      const colWidths = [22, 20, 26, 30, 28, 15, 20, 18, 16, 24, 15, 22];

      for (const cat of CATEGORIES) {
        const ws = wb.addWorksheet(cat, { views: [{ state: "frozen", ySplit: 1 }] });
        ws.columns = HEADERS.map((h, i) => ({ header: h, width: colWidths[i] || 18 }));

        const hRow = ws.getRow(1);
        hRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
        hRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F5A2B" } };
        hRow.alignment = { vertical: "middle", horizontal: "left" };

        const list = byCategory[cat];
        list.forEach((r, idx) => {
          const row = ws.addRow([
            r.id,
            r.date,
            r.name,
            r.college,
            r.email,
            r.phone,
            r.category,
            r.location || "",
            r.accommodation ? "Yes" : "No",
            r.utr,
            r.amount,
            r.status
          ]);
          if (idx % 2 === 1) {
            row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F7F0" } };
          }
        });

        ws.getColumn(11).numFmt = '"₹"#,##0';
        ws.autoFilter = { from: "A1", to: "L1" };
      }

      const buffer = await wb.xlsx.writeBuffer();
      const dateTag = new Date().toISOString().slice(0, 10);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="OBS49-Registrations-${dateTag}.xlsx"`);
      return res.status(200).send(Buffer.from(buffer));
    }

    return res.status(400).json({ error: "Invalid format. Use format=json or format=xlsx." });
  } catch (err) {
    console.error("Export error:", err);
    return res.status(500).json({ error: "Failed to load registrations." });
  }
};
