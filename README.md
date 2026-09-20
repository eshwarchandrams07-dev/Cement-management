# Nandi Traders - Cement Trading & Logistics ERP Platform

A comprehensive business management platform designed for cement dealerships, trading, distribution, and logistics operations. Features real-time stock management, dispatch tracking, dealer ledger aging, multi-brand price sheets, automated WhatsApp billing/reminders, and an AI-powered business analytics engine.

---

## 🚀 Key Features

- **📊 Executive Dashboard**: Real-time sales metrics, revenue tracking, monthly/daily volume analytics, and outstanding receivables.
- **📦 Multi-Brand Inventory**: Track stock across major brands (ACC, Ramco, Priya, Zuari) by cement grade (OPC 43, OPC 53, PPC, Supercrete).
- **🚚 Logistics & Dispatch Tracking**: Manage lorry dispatches, freight rates per ton/bag, driver details, and delivery statuses.
- **👥 Dealer Network & Ledgers**: Complete dealer directory with credit limits, payment terms, and automated aging analysis (0-30, 31-60, 61-90, 90+ days).
- **💰 Dynamic Pricing Calculator**: Live rate updates, freight calculations, unloading charges, and profit margin analysis.
- **🧾 Billing & Invoicing**: Generate GST-compliant invoices and gate passes.
- **📲 WhatsApp Integration**: One-click dispatch alerts, payment reminder messages, and invoice sharing via WhatsApp Web.
- **🤖 AI Business Assistant**: Integrated with Google Gemini for natural language business queries, inventory forecasting, and financial insights.

---

## 🛠️ Tech Stack

- **Frontend**: Vanilla JavaScript (ES Modules), HTML5, Modern CSS (Glassmorphic UI, responsive layouts)
- **Backend**: Node.js, Express.js
- **Database**: SQLite (embedded, persistent storage)
- **AI Engine**: Google Gemini API (`@google/genai`)

---

## 🏁 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (version 18 or higher recommended)
- npm (bundled with Node.js)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/eshwarchandrams07-dev/Cement-management.git
   cd Cement-management
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and add your Google Gemini API key:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

4. **Start the Application:**
   ```bash
   npm start
   ```
   Or run in development mode with auto-reload:
   ```bash
   npm run dev
   ```

5. **Open in Browser:**
   Navigate to [http://localhost:8080](http://localhost:8080) in your web browser.

---

## 📁 Project Structure

```
├── assets/          # Static brand assets and logos
├── css/             # CSS styling (variables, components, main layout)
├── data/            # SQLite database storage (excluded from git)
├── js/              # Frontend modular JavaScript controllers
│   ├── app.js       # Main application bootstrap and router
│   ├── dashboard.js # Executive metrics and charts
│   ├── inventory.js # Stock management
│   ├── orders.js    # Order processing
│   ├── logistics.js # Fleet and dispatch management
│   ├── dealers.js   # Customer directory & credit control
│   ├── aging.js     # Outstanding balance aging analysis
│   ├── assistant.js # Gemini AI assistant UI controller
│   └── whatsapp.js  # WhatsApp alert templates & integration
├── server/          # Node.js backend
│   ├── server.js    # Express REST API server
│   ├── db.js        # SQLite schema and database operations
│   └── aiQueryEngine.js # Gemini AI analytics query handler
├── package.json     # Node.js scripts and dependencies
└── .gitignore       # Security & runtime exclusions
```

---

## 🔒 Security Note

API keys and SQLite database files are excluded from version control via `.gitignore`. Never commit `.env` or local database files to public repositories.

---

## 📄 License

ISC License (or proprietary to Nandi Traders).
