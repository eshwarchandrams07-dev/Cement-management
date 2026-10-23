# Nandi Traders - Desktop Distribution & Packaging Guide

This guide explains how to package, test, and distribute Nandi Traders as an installable commercial desktop software product for Windows, macOS, and Linux.

---

## 1. Architectural Highlights

- **Local Data Storage Guarantee**:
  - The SQLite database (`nandi_traders.db`) and license file (`license.json`) are stored in the user's personal operating system directory:
    - **Windows**: `%APPDATA%\NandiTraders` (`C:\Users\<User>\AppData\Roaming\NandiTraders`)
    - **macOS**: `~/Library/Application Support/NandiTraders`
    - **Linux**: `~/.config/NandiTraders`
  - **Zero Data Loss on Updates**: When customers install a new software update or version, the installer updates the application binaries in `Program Files`, while the database in `%APPDATA%` remains **100% untouched and safe**.
- **Single-Instance Protection**:
  - The application uses `app.requestSingleInstanceLock()`. If a user attempts to launch the app twice, the second instance terminates immediately and brings the existing window to the front, preventing SQLite file locking conflicts.
- **Dynamic Port Selection**:
  - The desktop wrapper checks for port 8080. If 8080 is already used by another application, it automatically selects an available open port without crashing.
- **Embedded Web Server**:
  - The Node.js backend runs locally on the customer's machine inside a lightweight background child process. No internet connection is required for billing, stock management, or reporting.

---

## 2. Running in Desktop Mode (Development)

To test the desktop app locally on your machine:
```bash
npm run desktop
```
This starts the backend server in the background, attaches to the desktop window with native application menus, and maximizes the interface.

---

## 3. Building Installers for Distribution

To package the application into standalone installers for your customers:

### Building for Windows (`.exe` Installer & Portable)
```bash
npm run build:win
```
- Produces:
  - `dist-electron/Nandi Traders Setup 1.2.0.exe` (Professional NSIS installer with desktop shortcut and uninstaller).
  - `dist-electron/Nandi Traders 1.2.0.exe` (Standalone portable executable requiring no installation).

### Building for macOS (`.dmg`)
```bash
npm run build:mac
```
- Produces:
  - `dist-electron/Nandi Traders-1.2.0-arm64.dmg` (Drag-and-drop installer for Apple Silicon macOS).
  - `dist-electron/Nandi Traders-1.2.0.dmg` (macOS installer).

### Building for Linux (`.AppImage` & `.deb`)
```bash
npm run build:linux
```
- Produces:
  - `dist-electron/Nandi Traders-1.2.0.AppImage`
  - `dist-electron/nandi-traders_1.2.0_amd64.deb`

---

## 4. How Existing Customers Update to v1.2.0 (Zero Data Loss)

When you release a new version (e.g. `v1.2.0`), existing customers can upgrade seamlessly:

1. **Provide the new installer**: Send the customer the updated installer file (`Nandi Traders Setup 1.2.0.exe` or `.dmg`).
2. **Run Installer**: The customer simply runs the installer. They do **NOT** need to uninstall the old version.
3. **Automatic Data & License Preservation**:
   - The installer updates only the application binary files in `Program Files`.
   - The customer's active database (`nandi_traders.db`) and license file (`license.json`) are stored safely in `%APPDATA%\NandiTraders` (or `~/Library/Application Support/NandiTraders` on macOS).
   - Their active license key remains valid and activated.
   - All past orders, dealer ledgers, dispatch records, and payments remain 100% intact.
4. **Auto-Migration on Launch**:
   - The application automatically runs schema migrations on startup.
   - All newly added features are immediately available:
     - 🤖 **Universal Multi-Provider AI Assistant** (Seamless support for Google Gemini, Anthropic Claude, OpenAI ChatGPT, and xAI Grok with intelligent SQLite offline query engine)
     - 📑 **Comprehensive Customer Statement & Ledger** (Complete running debit/credit balance, payment mode tracking, date-range filtering, and 1-click PDF/Print statement generation)
     - 🔄 **Dealer Balance Reconciliation** (Automatic verification of running balances against invoices and payment receipts)
     - 🚚 **Delivery Filter Tabs** (Quick filters for Today, Tomorrow, and +2 delivery dates)
     - 📊 **Aging Analysis Upgrades** (Overhaul of overdue tracking with WhatsApp reminder integrations)
     - 🧮 **Dashboard Landed Rate Calculator** (Real-time freight + unloading + GST landed rate calculations)
     - 📦 **Shop Cement Stock KPI in total physical bags**
     - 🏢 **Multi-Trader White-Labeling** (Change business name throughout the app)
     - 🏷️ **Cement Brand Portfolio** (Add & Delete cement brands)

---

## 5. How to Sell & License to Customers

1. **Provide Installer**: Send the customer the setup file (`Nandi Traders Setup 1.1.0.exe`).
2. **First Run (0-Day Initial Trial)**: The customer installs the application. Out of the box, they have a **0-day trial** (read-only mode), ensuring that you control when trials and commercial licenses are granted.
3. **Getting the Customer's Hardware ID**:
   - The customer opens the app (or navigates to **Settings -> Software License & Subscription**).
   - They click the **📋 Copy** button next to their Machine Hardware ID (HWID) and send it to you via WhatsApp or Email.
4. **Issuing their License**:
   - **For a 14-Day Trial License**:
     ```bash
     node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<CUSTOMER_HWID>" --trial
     ```
   - **For an Annual Commercial License**:
     ```bash
     node scripts/issueLicense.js --name "Sri Balaji Traders" --hwid "<CUSTOMER_HWID>" --days 365 --plan "Annual Pro"
     ```
   - Copy the generated JSON license token and send it to the customer.
5. **Activation**:
   - The customer clicks **🔑 Activate License Key** in their app, pastes the token, and clicks Activate.
   - The desktop app verifies the digital signature locally and unlocks full access for the duration (14 days for trial, or 365 days for annual).

---

## 6. Subscription Expiry & Data Safety Guarantee

If a customer's subscription expires:
1. **Grace Period (7 Days)**: They receive a warning banner, but write operations remain enabled.
2. **Read-Only Mode**: After the grace period, write operations (creating new orders, adding inward stock) are paused.
3. **Existing Data is Never Deleted or Locked**:
   - The customer can search, view, and audit all past customer ledgers.
   - They can reprint historical invoices.
   - They can export their full database anytime using **Backup & Export Database** (`.db` or `.json`).
4. **Renewal**: When the customer renews, entering their new key restores 100% full billing capability without losing a single record.

---

## 7. Online Cloud Drive Backup (Google Drive / OneDrive / Dropbox)

Traders can protect their business records from hard drive failure, theft, or computer damage using the built-in **Online Cloud Drive Backup**:

1. **How it Works**:
   - The desktop app detects installed cloud drive folders (Google Drive `G:\My Drive`, OneDrive, or Dropbox) automatically.
   - Alternatively, traders can click **📁 Browse Folder** to choose any folder inside their cloud sync directory.
2. **Features**:
   - **One-Click Backup**: Clicking **☁️ Backup to Cloud Now** creates an atomic SQLite snapshot named:
     `<BusinessName>_Backup_YYYY-MM-DD_HHmmss.db`
   - **Automatic Exit Backup**: When enabled (default: ON), the app automatically creates a dated backup whenever the application is closed.
   - **Instant Cloud Sync**: Because the backup is saved directly into the trader's Google Drive or OneDrive folder, the cloud desktop client automatically uploads it to the trader's personal cloud storage without needing any technical API keys or OAuth setup.
   - **Open Cloud Folder**: The **📂 Open Folder** button opens the destination folder directly in Windows Explorer or macOS Finder.

---

## 8. System Transfer & Cloud Recovery (Moving to a New Computer)

When a trader purchases a new PC, replaces a broken laptop, or reformats Windows:

1. **Setup on New PC**:
   - The trader installs the app on their new computer.
   - They log in to their Google Drive / OneDrive desktop sync client on the new PC so their files sync locally.
2. **Effortless 1-Click Recovery**:
   - The trader launches the app and clicks **🔄 System Transfer & Recovery** (visible right on the sidebar footer and in **Settings -> Database Safety & Backup Center**).
   - The app **automatically scans** their Google Drive, OneDrive, and Dropbox for existing backups (`*.db` or `*.json`).
   - Discovered backups are displayed with the trader's business name, date, dealer count, order count, and size.
   - Alternatively, they can click **📁 Browse File** to select any backup from their drive or USB stick.
3. **Verified Integrity & Safe Restoration**:
   - The app verifies SQLite database integrity before restoring.
   - It shows a preview card confirming firm name and record counts.
   - It automatically creates a safeguard snapshot of current records before restoring.
   - On clicking **🚀 Restore Business Data**, all customer ledgers, booked orders, invoices, and cement inventory are restored immediately onto the new PC.
