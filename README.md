# StockOS — Inventory Management System

A full-stack inventory management system built with Node.js, Express, MongoDB, and vanilla HTML/CSS/JS.

## Features

- Inventory Management — Add stock as individual items with auto-generated SKUs
- Sales Recording — Sell items by name+size, tracks revenue automatically
- Stock Checks — Compare physical count vs system count, flags missing items
- Audit Logs — Complete trail of every action (sales, stock adds, checks)
- Auth System — JWT-based login with owner/staff roles
- Dashboard — Real-time stats: in-stock, sold, missing, revenue

## Project Structure

```
inventory-app/
├── backend/
│   ├── config/db.js
│   ├── models/         (Item, User, Log)
│   ├── middleware/     (JWT auth)
│   ├── routes/         (auth, items, sales, stock, logs)
│   ├── controllers/    (business logic)
│   ├── server.js
│   └── .env.example
└── frontend/
    ├── pages/          (login, dashboard, inventory, sales, stock, logs)
    ├── js/api.js       (shared utilities)
    └── css/style.css
```

## Setup

### 1. Prerequisites
- Node.js 18+
- MongoDB (local or Atlas)

### 2. Backend Setup

```bash
cd backend
cp .env.example .env
# Edit .env with your MongoDB URI and JWT secret

npm install
npm start
# Server runs on http://localhost:5000
```

### 3. Frontend Setup

No build step needed. Open `frontend/pages/login.html` in a browser.

**For local dev**, use a simple static server:
```bash
cd frontend
npx serve .
# or
python3 -m http.server 3000
```

Then open: `http://localhost:3000/pages/login.html`

### 4. First Run

1. Go to the login page
2. Click "Register" tab
3. Create an owner account
4. Sign in and start adding inventory

## API Endpoints

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Get JWT token |
| POST | `/api/items/add` | Add stock items |
| GET  | `/api/items` | List items (filterable) |
| GET  | `/api/items/grouped` | Grouped by name+size |
| POST | `/api/sales` | Record a sale |
| GET  | `/api/sales/history` | Sales history |
| GET  | `/api/stock/summary` | Dashboard stats |
| POST | `/api/stock/check` | Run stock check |
| GET  | `/api/logs` | Activity logs |

## Environment Variables

```
MONGO_URI=mongodb://localhost:27017/inventory_db
JWT_SECRET=your_super_secret_key_here
PORT=5000
```

## How Stock Checks Work

1. Enter item name, size, and physical count
2. System compares against its `in_stock` count
3. If physical < system — items are marked `missing`
4. Missing items appear on the Stock Check page with estimated loss value

## Notes

- All prices in KES (Kenyan Shillings)
- SKUs are auto-generated: `ITEMNAME-SIZE-TIMESTAMP-INDEX`
- JWT tokens expire after 24 hours
- Frontend expects backend on `http://localhost:5000` (edit `API_BASE` in `js/api.js` to change)

## Kenya Market Roadmap

### Phase 0 — Core (Complete)
- Inventory management with auto-generated SKUs
- Sales recording by name and size
- Stock checks with missing item detection
- Audit logs for all actions
- JWT authentication with owner/staff roles
- Dashboard with real-time statistics
- KES currency support

### Phase 1 — Foundation (Complete)
- Paystack integration for payments (M-Pesa, Card, Bank Transfer)
- Offline-first PWA with service worker and IndexedDB
- Kiswahili and English language support (i18n)
- WhatsApp Business API for notifications and receipts
- Payment webhook handling and reconciliation

### Phase 2 — Compliance and Credit (Complete)
- Customer management (wholesale/retail, credit limits, payment terms)
- Credit sales with KRA TIMS-compliant invoices
- KRA TIMS integration (mock mode for testing)
- Automated payment reminders via WhatsApp
- Z-Reports and VAT Returns
- Receivables aging reports
- TIMS audit log

### Phase 3 — Scale and Channels (Complete)
- Multi-location and branch management (warehouse, branch, franchise, agent)
- Inter-location stock transfers with approval workflow
- USSD and SMS integration via Africa's Talking
- Camera-based barcode and QR code scanning (frontend ready)
- Supplier management with categories, ratings, lead times
- Purchase order workflow (draft → sent → acknowledged → confirmed → received)
- Reorder suggestions based on low stock thresholds
- Digital receipt delivery via WhatsApp, SMS, Email

### Phase 4 — Intelligence (In Progress)
- Voice commands (English first, Kiswahili planned)
- Smart stock alerts with velocity-based thresholds
- Demand forecasting (simple moving average)
- Advanced analytics (cohort, ABC analysis, margins)
- Mobile app wrapper (Capacitor/Ionic)

### Technical Debt (Ongoing)
- Unit, integration, and end-to-end testing
- CI/CD pipeline with GitHub Actions
- Monitoring and error tracking
- Security hardening and audits
- API documentation with OpenAPI/Swagger