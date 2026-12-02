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

/**
 * Prevents Excel/Google Sheets CSV/Formula Injection
 * by prefixing cells starting with =, +, -, @, tab, or CR with a single quote.
 */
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

  const key = rawKey.replace(/\\n/g, "\n");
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

/**
 * Ensures the 3 category tabs (Delegate, Research Scholar, Student Delegate) exist with headers.
 */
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

  // Ensure header row is present in each category tab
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

/**
 * Reads all rows from all 3 category tabs.
 */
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
    for (const r of rows) {
      if (!r || !r[0]) continue;
      const item = {
        id: r[0] || "",
        date: r[1] || "",
        name: r[2] || "",
        college: r[3] || "",
        email: r[4] || "",
        phone: r[5] || "",
        category: r[6] || cat,
        location: r[7] || "",
        accommodation: r[8] === "Yes",
        utr: r[9] || "",
        amount: Number(r[10]) || 0,
        status: r[11] || "Pending Verification"
      };
      byCategory[cat].push(item);
      all.push(item);
    }
  });

  return { byCategory, all };
}

/**
 * Checks if a UTR already exists in any of the 3 tabs.
 */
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

/**
 * Appends a sanitized registration record to its category tab.
 */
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

module.exports = {
  CATEGORIES,
  HEADERS,
  safeCell,
  getAllRegistrations,
  utrExists,
  appendRegistration
};
