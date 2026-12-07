# SuvarnaCare Unified Backend (`patientService`)

Consolidated Node.js / Express / TypeScript backend for **SuvarnaCare** running on port `5001` (`SuvarnaCareUnifiedService`).

## Modules & Route Groups
- **System & Diagnostics:**
  - `GET /health` & `GET /api/v1/health` — Public health, MySQL connectivity, scheduler status, and WhatsApp mode
  - `GET /api/v1/diagnostics/logs` — Authenticated API and connection event ring buffer
- **Authentication (`/api/auth`):** Register, login, demo token issuance, JWT verify
- **Patients (`/api/patients`):** Paginated CRUD, search, and Pushya attendance/dose history (automatically queues Stage `3` `+1 day` thank-you reminders on attendance)
- **Reminders, Templates & Campaigns (`/api/reminders`):**
  - Pushya Nakshatra calendar CRUD (`/pushya-dates`)
  - Advance alerts (Stage `1`: 1 day before), thank-you follow-ups (Stage `3`: 1 day after attendance), and statistics
  - Doctor custom WhatsApp templates (`/whatsapp/templates`)
  - Personalized WhatsApp preview, single/bulk/session thank-you sends, audit logs
  - WhatsApp broadcast campaigns (`/campaigns`)
  - Automated daily scheduler (`/scheduler/status`, `/scheduler/trigger`)

## Configuration & Storage
- Primary storage: **MySQL** (`127.0.0.1:3306`, database `suvarnacaredb` in `.env.dev`, compatible with local XAMPP MySQL)
- Automatic failover: local JSON stores inside `data/` (`patients.db.json`, `doctors.db.json`, `reminders.db.json`)

## Scripts
```bash
npm run start:dev   # Start development server with nodemon + ts-node/esm on :5001
npm run build       # Compile TypeScript to dist/
npm start           # Run compiled dist/main.js
npm run lint        # Run ESLint across TypeScript source files
```
