# SmartSchool Management System

A full-stack school management system built with **Node.js**, **Express.js**, **MongoDB Atlas (Mongoose)**, and a lightweight **HTML5 / CSS3 / Vanilla JavaScript** frontend (no build step, no frontend framework).

---

## Features

- **Authentication & RBAC:** Secure JWT authentication in HTTP-only cookies with 5 roles (`SUPER_ADMIN`, `SCHOOL_ADMIN`, `TEACHER`, `STUDENT`, `PARENT`), forgot/reset password, and rate limiting.
- **Controlled Registration:** Role-specific sign-up for Students, Parents, and Teachers using school-issued expiring hashed registration codes and admin approval queue (`registration-requests.html`).
- **Core Administration:** Students, Teachers & Staff, Academic Sessions, Classes, Sections, Subjects, and Teacher Assignments.
- **Daily Operations:** Student & Teacher Attendance, Leave Management, Timetable & Periods, Assignments with secure uploads, Library catalog/circulation/fines, and role-scoped Notifications.
- **Exams & Finance:** Examinations, Schedules, Grade Scales, Results, PDF Report Cards, Fee Structures, Invoices, Payments, Concessions, and PDF Receipts.
- **Self-Service Portals:** Dedicated Student Portal (`student-portal.html`) and Parent Portal (`parent-portal.html`) with multi-child switching and strict ownership checks.

---

## Prerequisites

- **Node.js** v20+ (tested on v24) and npm
- **MongoDB Atlas** cluster (or local MongoDB instance)
- **VS Code** with the **Live Server** extension (or any static file server)

---

## Setup Instructions (Windows PowerShell)

### 1. Configure Environment Variables

Copy the example file inside `backend/` and fill in your real values:

```powershell
cd backend
Copy-Item .env.example .env
```

Edit `backend/.env` and set at least:
- `MONGODB_URI` — your MongoDB Atlas connection string
- `JWT_SECRET` — a long random string (64+ characters)
- `FRONTEND_URL` — the exact URL serving `frontend/` (default `http://127.0.0.1:5500`)

> **Security:** Never commit `backend/.env` to Git. It is already listed in `.gitignore`.

### 2. Install & Start the Backend

```powershell
cd backend
npm install
npm run dev
```

The API starts on `http://localhost:5000` (health check: `http://localhost:5000/api/health`).

### 3. Create the First Super Admin Account

In a separate PowerShell window (either fill `SUPER_ADMIN_*` in `backend/.env` or answer the interactive prompts):

```powershell
cd backend
npm run setup:super-admin
```

### 4. Start the Frontend

1. Open the `SmartSchool` workspace folder in **VS Code**.
2. Right-click `frontend/index.html` and click **Open with Live Server**.
3. Open `http://127.0.0.1:5500/frontend/login.html` (or `http://127.0.0.1:5500/login.html` if `frontend/` is your Live Server root).

---

## Configuring the API Address

The frontend reads the backend URL from a single place in `frontend/assets/js/config.js`:

- Override **before** `config.js` loads by setting `window.SMARTSCHOOL_API_BASE_URL = 'https://your-api.example.com/api';` in an inline `<script>`, or
- Edit `DEFAULT_API_BASE_URL` at the top of `frontend/assets/js/config.js`.

For local development with Live Server at `http://127.0.0.1:5500`, keep the default `http://127.0.0.1:5000/api` so `SameSite=Lax` HTTP-only cookies work reliably in all browsers.

---

## Quality Checks

From the `backend/` folder:

```powershell
npm run lint   # Run ESLint across backend and frontend JS
npm test       # Run backend unit tests (no live database required)
```
