const { google } = require("googleapis");

const CATEGORIES = ["Delegate", "Research Scholar", "Student Delegate"];
const HEADERS = [
  "Receipt ID",
  "Date (IST)",
  "Full Name",
  "College / University",
  "Email",
  "Phone",
  "Category",
  "Coming From",
  "Accommodation",
  "UTR / Transaction ID",
  "Amount (INR)",
  "Status"
];

function safeCell(val) {
  const s = String(val ?? "").trim();
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function getSheetsClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_PRIVATE_KEY;
  const sheetId = process.env.GOOGLE_SHEET_ID;

  if (!email || !rawKey || !sheetId) {
    throw new Error("Missing Google Sheets environment variables (GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY).");
  }

  const key = rawKey.replace(/^["']|["']$/g, "").replace(/\\n/g, "\n");
  const auth = new google.auth.JWT({
    email,
    key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"]
  });

  return {
    sheets: google.sheets({ version: "v4", auth }),
    sheetId
  };
}

async function ensureCategoryTabs(sheets, sheetId) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: sheetId,
    fields: "sheets.properties.title"
  });
  const existing = new Set((meta.data.sheets || []).map(s => s.properties.title));
  const missing = CATEGORIES.filter(c => !existing.has(c));

  if (missing.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: {
        requests: missing.map(title => ({
          addSheet: { properties: { title } }
        }))
      }
    });
  }

  for (const tab of CATEGORIES) {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `'${tab}'!A1:L1`
    });
    const firstRow = res.data.values && res.data.values[0];
    if (!firstRow || firstRow.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `'${tab}'!A1:L1`,
        valueInputOption: "RAW",
        requestBody: { values: [HEADERS] }
      });
    }
  }
}

async function getAllRegistrations() {
  const { sheets, sheetId } = getSheetsClient();
  await ensureCategoryTabs(sheets, sheetId);

  const ranges = CATEGORIES.map(tab => `'${tab}'!A2:L`);
  const res = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: sheetId,
    ranges
  });

  const byCategory = {
    "Delegate": [],
    "Research Scholar": [],
    "Student Delegate": []
  };
  const all = [];

  (res.data.valueRanges || []).forEach((vr, idx) => {
    const cat = CATEGORIES[idx];
    const rows = vr.values || [];
    rows.forEach((r, i) => {
      if (!r || !r[0]) return;
      const item = {
        rowNumber: i + 2, // 1-indexed sheet row (row 1 is header)
        id: String(r[0] || "").replace(/^'/, ""),
        date: String(r[1] || "").replace(/^'/, ""),
        name: String(r[2] || "").replace(/^'/, ""),
        college: String(r[3] || "").replace(/^'/, ""),
        email: String(r[4] || "").replace(/^'/, ""),
        phone: String(r[5] || "").replace(/^'/, ""),
        category: String(r[6] || cat).replace(/^'/, ""),
        location: String(r[7] || "").replace(/^'/, ""),
        accommodation: r[8] === "Yes",
        utr: String(r[9] || "").replace(/^'/, ""),
        amount: Number(r[10]) || 0,
        status: String(r[11] || "Pending Verification").replace(/^'/, "")
      };
      byCategory[cat].push(item);
      all.push(item);
    });
  });

  return { byCategory, all };
}

async function utrExists(utr) {
  const { sheets, sheetId } = getSheetsClient();
  await ensureCategoryTabs(sheets, sheetId);

  const ranges = CATEGORIES.map(tab => `'${tab}'!J2:J`);
  const res = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: sheetId,
    ranges
  });

  const target = utr.toUpperCase();
  for (const vr of res.data.valueRanges || []) {
    for (const row of vr.values || []) {
      if (row[0] && String(row[0]).trim().replace(/^'/, "").toUpperCase() === target) {
        return true;
      }
    }
  }
  return false;
}

async function appendRegistration(rec) {
  const { sheets, sheetId } = getSheetsClient();
  await ensureCategoryTabs(sheets, sheetId);

  const row = [
    safeCell(rec.id),
    safeCell(rec.date),
    safeCell(rec.name),
    safeCell(rec.college),
    safeCell(rec.email),
    safeCell(rec.phone),
    safeCell(rec.category),
    safeCell(rec.location || ""),
    rec.accommodation ? "Yes" : "No",
    safeCell(rec.utr),
    rec.amount,
    "Pending Verification"
  ];

  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId,
    range: `'${rec.category}'!A:L`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [row] }
  });
}

async function updateRegistrationStatus(category, rowNumber, newStatus) {
  const { sheets, sheetId } = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: sheetId,
    range: `'${category}'!L${rowNumber}`,
    valueInputOption: "RAW",
    requestBody: { values: [[safeCell(newStatus)]] }
  });
}

module.exports = {
  CATEGORIES,
  HEADERS,
  safeCell,
  getAllRegistrations,
  utrExists,
  appendRegistration,
  updateRegistrationStatus
};
