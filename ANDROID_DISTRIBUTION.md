# CemSteax - Android Mobile Distribution & Google Drive Sync Guide

This guide explains how to package, test, and distribute **CemSteax** as an installable Android application (`.apk`) and how the Google Drive bidirectional sync operates between the Desktop Shop PC and the Android Phone.

---

## 1. Architecture Overview

```
                      ┌────────────────────────────┐
                      │    ☁️ Google Drive Cloud    │
                      │  (Zero Server Hosting Cost) │
                      └─────────────┬──────────────┘
                                    │
           ┌────────────────────────┴────────────────────────┐
           ▼                                                 ▼
┌─────────────────────────────┐                   ┌─────────────────────────────┐
│   🖥️ Shop Desktop PC         │                   │   📱 Android Mobile App     │
│   (Windows / macOS / Linux) │                   │   (Capacitor Native APK)    │
│                             │                   │                             │
│ • Local SQLite engine       │                   │ • Local-First Mobile Engine │
│ • Auto-backup on App Close  │                   │ • Top Mobile Drive Sync Bar │
│ • Auto-sync on App Launch   │                   │ • 1-Click WhatsApp Invoices │
│ • Generates Master .db &    │                   │ • Reads / Writes Drive Sync │
│   cross-platform .json sync │                   │   files (.db & .json)       │
└─────────────────────────────┘                   └─────────────────────────────┘
```

---

## 2. Project Structure for Android

- **`android/`**: Complete native Android Studio project.
- **`www/`**: Clean compiled web bundle (`index.html`, `css/`, `js/`, `assets/`).
- **`scripts/buildMobile.js`**: Packaging script that bundles web assets into `www/`.
- **`js/mobileSync.js`**: Dedicated Mobile Drive & Wi-Fi sync engine.
- **`capacitor.config.json`**: Capacitor native configuration (`com.cemsteax.cementerp`).

---

## 3. How the Google Drive Mobile Sync Works

### A. Pulling Latest Shop Records to Android (`📥 Pull`)
1. On your phone, tap the **`📥 Pull`** button in the top Drive Sync bar.
2. The phone opens your native Android file selector (showing **Google Drive**).
3. Select your latest sync file (e.g. `CemSteax_Sync_Latest.json` or `.db`).
4. The Android app instantly loads all customer balances, orders, lorry dispatches, and cement stock.

### B. Pushing Updates Back to Google Drive (`📤 Push`)
1. If you collect cash on-site or create an order on your phone, tap **`📤 Push`**.
2. Android opens the Share sheet or saves the updated `CemSteax_Sync_Latest.json` directly into your Google Drive backup folder.
3. The next time you open your **Shop PC**, it automatically detects the file and merges the new payments and orders!

### C. Direct Wi-Fi Sync at the Shop (`⚡ Wi-Fi`)
1. When your phone and your Shop PC are connected to the same shop Wi-Fi network, tap the **`⚡`** button.
2. Enter your PC's IP address (e.g. `192.168.1.15:8080`).
3. The phone syncs live with the Shop PC in **under 1 second**!

---

## 4. How to Build the Android APK

### Prerequisites:
- [Android Studio](https://developer.android.com/studio) installed on your computer.

### Step 1: Sync the latest code to Android
Run from the root directory:
```bash
npm run android:sync
```
*(This builds `www/` and syncs everything into `android/app/src/main/assets/public/`)*

### Step 2: Open in Android Studio
Run:
```bash
npm run android:open
```
Or open the `android` folder directly in Android Studio.

### Step 3: Build the `.apk`
1. In Android Studio, go to the top menu:  
   👉 **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**
2. In about 30 seconds, Android Studio will show a popup:  
   *"APK(s) generated successfully for 1 module"*
3. Click **locate** to find `app-debug.apk` in:  
   `android/app/build/outputs/apk/debug/app-debug.apk`

---

## 5. Installing on Your Android Phone
1. Transfer `app-debug.apk` to your Android phone via WhatsApp, Google Drive, or USB.
2. Tap the file on your phone and choose **Install**.
3. Launch **CemSteax** from your home screen!

