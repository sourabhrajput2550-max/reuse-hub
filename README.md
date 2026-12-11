# ♻️ ReUse Hub – Donation & Reuse Platform

A web-based social-impact platform that connects donors with verified NGOs, orphanages
and shelters for doorstep collection of unused clothes and household items.

## Features

| Role  | What they can do |
|-------|------------------|
| **Donor** | Register, browse verified organisations, schedule a doorstep pickup, track status on a timeline, cancel requests, raise issues, view donation history and impact stats |
| **NGO / Orphanage / Shelter** | Register (requires admin verification), receive requests, accept or decline, schedule pickups, mark collected, confirm receipt |
| **Admin** | Verify organisations, manage item categories, monitor all donations, handle complaints, view KPIs (repeat-donor rate, average collection time), export CSV reports |

Other highlights: role-based JWT authentication, bcrypt-hashed passwords, in-app notifications,
search and filters, responsive mobile navigation, toasts, modals and animated dashboards.

## Tech Stack

- **Backend:** Node.js, Express.js, JSON-file persistence (easy to swap for MongoDB/PostgreSQL)
- **Auth:** JSON Web Tokens (`jsonwebtoken`), password hashing (`bcryptjs`)
- **Frontend:** HTML5, CSS3, vanilla JavaScript single-page app (hash router), Google Fonts (Poppins + Inter)

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. (Optional) configure environment
cp .env.example .env        # then edit JWT_SECRET
export $(grep -v '^#' .env | xargs)   # Linux/macOS (or set the variables manually on Windows)

# 3. Start the server
npm start                   # or: npm run dev  (auto-reload)

# 4. Open the app
http://localhost:3000
```

The first run seeds sample data into `data/db.json`.

### Demo accounts

| Role  | Email                    | Password     |
|-------|--------------------------|--------------|
| Admin | admin@donate.local       | admin123     |
| Donor | donor@donate.local       | password123  |
| NGO   | ngo@donate.local         | password123  |

A pending (unverified) NGO is also seeded: `sunrise@donate.local` / `password123`. Log in as admin and verify it from **Verify NGOs**.

## Project Structure

```
reuse-hub/
├── server.js                 # Express app entry point
├── package.json
├── .env.example
├── data/                     # JSON database (auto-created)
├── src/
│   ├── db.js                 # Storage layer + seed data
│   ├── notify.js             # Notification helper
│   ├── middleware/
│   │   └── auth.js           # JWT auth, role guard, public user mapper
│   └── routes/
│       ├── index.js          # Mounts all API routers
│       ├── auth.js           # Register, login, profile
│       ├── ngos.js           # Public directory, categories, impact stats
│       ├── donations.js      # Donation lifecycle, stats, complaints
│       ├── notifications.js  # User notifications
│       └── admin.js          # KPIs, verification, categories, complaints, CSV export
└── public/
    ├── index.html            # SPA shell
    ├── css/style.css         # Design system and responsive styles
    └── js/
        ├── api.js            # fetch wrapper with JWT
        ├── app.js            # Router, navigation, public pages, forms
        └── dashboards.js     # Donor, NGO and admin dashboards
```

## REST API Overview

| Method | Endpoint | Access | Purpose |
|--------|----------|--------|---------|
| POST | `/api/auth/register` | Public | Register donor or NGO |
| POST | `/api/auth/login` | Public | Log in, returns JWT |
| GET | `/api/auth/me` | Auth | Current user |
| PUT | `/api/auth/profile` | Auth | Update profile |
| GET | `/api/ngos` | Public | Verified organisations (`?q=`, `?type=`) |
| GET | `/api/ngos/categories` | Public | Active item categories |
| GET | `/api/ngos/impact` | Public | Landing-page impact figures |
| POST | `/api/donations` | Donor | Create donation request |
| GET | `/api/donations` | Auth | Donations visible to you (`?status=`) |
| GET | `/api/donations/stats` | Donor | Donor dashboard stats |
| PATCH | `/api/donations/:id/status` | Donor / NGO / Admin | Move donation through lifecycle |
| POST | `/api/donations/:id/complaint` | Involved parties | Raise an issue |
| GET | `/api/notifications` | Auth | Notifications and unread count |
| PATCH | `/api/notifications/read-all` | Auth | Mark all as read |
| GET | `/api/admin/stats` | Admin | Platform KPIs |
| GET | `/api/admin/users` | Admin | All users |
| PATCH | `/api/admin/users/:id/verify` | Admin | Verify or revoke an NGO |
| GET/POST | `/api/admin/categories` | Admin | List / add categories |
| PATCH | `/api/admin/categories/:id` | Admin | Enable / disable category |
| GET | `/api/admin/complaints` | Admin | All complaints |
| PATCH | `/api/admin/complaints/:id` | Admin | Resolve a complaint |
| GET | `/api/admin/report.csv` | Admin | Download donation report |

### Donation lifecycle

```
requested ──► accepted ──► scheduled ──► collected ──► received
    │             │             │
    ├──► rejected │             └──► (donor or NGO may cancel before collection)
    └──► cancelled (donor)
```

## Production Notes

- Set a strong `JWT_SECRET` in your environment.
- Replace the JSON store in `src/db.js` with MongoDB or PostgreSQL for multi-instance deployments.
- Serve behind HTTPS (e.g. Nginx, AWS ALB, Vercel/Render with TLS).
- Deploy to AWS, Render, Railway, or any Node-capable host; the frontend is served by Express.
