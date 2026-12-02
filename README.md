# 49th OBS Annual Conference – Registration App (Vercel + Google Sheets)

Ready-to-deploy registration portal with:
- **Separated 3-Category Storage:** Automatically creates and maintains 3 separate tabs (`Delegate`, `Research Scholar`, `Student Delegate`) in Google Sheets.
- **One-Click Excel (.xlsx) Export:** Password-protected Organizer Portal downloads a formatted `.xlsx` workbook with a `Summary` sheet + the 3 separated category sheets.
- **Automatic Receipts:** Instant printable/downloadable HTML receipt on screen + automated email receipt via Gmail SMTP.
- **Security Hardening:** Server-side fee calculation, server-side registration deadline (`22 Dec 2026 IST`), duplicate UTR rejection, Excel formula-injection sanitization, IP rate limiting, honeypot bot trap, and server-verified Organizer authentication.

---

## Setup Guide (10 Minutes)

### Step 1: Create the Google Sheet & Service Account
1. Create a new blank **Google Sheet** and copy its **Spreadsheet ID** from the URL:
   `https://docs.google.com/spreadsheets/d/<GOOGLE_SHEET_ID>/edit`
2. Go to [Google Cloud Console](https://console.cloud.google.com/), create a project, and enable the **Google Sheets API**.
3. Go to **IAM & Admin → Service Accounts → Create Service Account**.
4. Open the created Service Account → **Keys → Add Key → Create new key (JSON)**.
5. From the downloaded JSON, copy `client_email` (`GOOGLE_SERVICE_ACCOUNT_EMAIL`) and `private_key` (`GOOGLE_PRIVATE_KEY`).
6. Open your Google Sheet → click **Share** → add the `client_email` as an **Editor**.

### Step 2: Enable Gmail App Password (for Email Receipts)
1. Sign in to `ccbotany2026@gmail.com` → **Google Account → Security → 2-Step Verification** (turn on).
2. Search for **App Passwords** → create one named `OBS49 Vercel` → copy the 16-character password (`SMTP_PASS`).

### Step 3: Deploy to Vercel
1. Push this folder to a GitHub repository (or run `npx vercel` from this folder).
2. In **Vercel Dashboard → Project Settings → Environment Variables**, add:
   - `GOOGLE_SHEET_ID`
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `GOOGLE_PRIVATE_KEY` (paste the full key including `-----BEGIN PRIVATE KEY-----...`)
   - `ADMIN_PASSWORD` (choose a strong password for organizers)
   - `SMTP_USER` (`ccbotany2026@gmail.com`)
   - `SMTP_PASS` (your 16-char Gmail App Password)
   - `ORG_EMAIL` (`ccbotany2026@gmail.com`)
3. Click **Deploy**.

### Organizer Access
Click **Organizer Portal** at the bottom of the page (or visit `https://your-site.vercel.app/#admin`), enter `ADMIN_PASSWORD`, view the 3 separated tabs live, and click **Download Excel (.xlsx – 3 Sheets)** anytime.
