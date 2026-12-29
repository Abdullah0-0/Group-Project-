# University of Peshawar — Campus Lost & Found

Full-stack Lost & Found web portal for the University of Peshawar (`frontend/` React 18 + Vite + Tailwind, `backend/` Node + Express + Prisma + **MySQL**).

## 1. Set up MySQL Database

You can use **MySQL Server 8**, **XAMPP (MariaDB/MySQL)**, **WAMP**, or **Docker**:

1. Start MySQL and create the database:
   ```sql
   CREATE DATABASE campus_lost_found CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
   *(Or run [backend/sql/schema.sql](backend/sql/schema.sql) directly in MySQL Workbench / phpMyAdmin to create the database, tables, foreign keys, indexes, and default University of Peshawar locations.)*

2. Configure backend environment:
   ```bash
   cd backend
   copy .env.example .env
   ```
   Edit `backend/.env` and set your real MySQL credentials in `DATABASE_URL`:
   ```env
   DATABASE_URL="mysql://root:YOUR_PASSWORD@localhost:3306/campus_lost_found"
   SESSION_SECRET="use-a-long-random-string"
   ADMIN_SIGNUP_CODE="uop-admin-2026"
   ADMIN_EMAIL="admin@uop.edu.pk"
   ADMIN_PASSWORD="change-me-123"
   ```

3. Generate Prisma client, push schema to MySQL, and seed locations + initial admin:
   ```bash
   cd backend
   npm install
   npm run setup
   ```

## 2. Create Additional Admin Accounts

- **Via CLI (recommended):**
  ```bash
  cd backend
  npm run create-admin -- "Your Name" youradmin@uop.edu.pk YourStrongPassword
  ```
- **Via Web UI:** On `/login`, switch to **Create account**, check **Register as campus admin (invite code required)**, and enter the `ADMIN_SIGNUP_CODE` from `backend/.env`.

## 3. Run the App

Terminal 1 (backend — port `4000`):
```bash
cd backend
npm run dev
```

Terminal 2 (frontend — port `5173`, proxies `/api` to `http://localhost:4000`):
```bash
cd frontend
npm install
npm run dev
```

Check backend + MySQL health anytime at `http://localhost:4000/api/v1/health`.
