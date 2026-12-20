# LuuKyone Platform Documentation & API Specification

**Version:** 1.0.0  
**Application Name:** LuuKyone (Traveler Extra Space Classifieds)  
**Description:** Peer-to-peer community platform connecting international travelers with spare baggage allowance to senders needing parcels, documents, and gifts transported. Features direct WhatsApp, Viber, and Telegram contact channels, comprehensive Cargo Service partner directories, volumetric weight calculators, and real-time Firebase Firestore synchronization.

---

## 1. System Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React icons, Motion animations.
- **Backend & API:** Node.js (v22+), Express.js REST API with zero-dependency Gzip compression, strict rate limiting, CORS protection, and secure header sanitization (`server.ts`).
- **Database & Persistence:** Firebase Firestore (multi-user real-time sync with offline fallback and localStorage persistence) + JSON-backed server storage (`server/storage.ts`).
- **Mobile Capabilities:** Progressive Web App (PWA) manifest, service workers, Android native wrapper structure (`/android`).

---

## 2. Core Modules & Data Models

### A. Trips (`TripPost`)
Peer-to-peer baggage space classifieds posted by travelers.
- **Fields:** `id`, `userId`, `traveler` (name, avatar, contacts), `departureCity`, `departureCountry`, `arrivalCity`, `arrivalCountry`, `lastDropOffDate`, `checkOutDate`, `weightAvailableKg`, `feeType` (`free` | `voluntary_tip` | `shared_cost`), `currency`, `acceptedItems`, `prohibitedItems`, `announcement`, `status` (`active` | `fully_booked` | `completed`), `createdAt`, `updatedAt`.

### B. Cargo Partners (`CargoPartner`)
Verified commercial cargo forwarding companies with branch warehouses and freight rate schedules.
- **Fields:** `id`, `name`, `shortName`, `categoryLabel`, `tagline`, `feedText`, `description`, `logoUrl`, `fallbackLogoUrl`, `websiteUrl`, `establishedYear`, `isActive`, `subscriptionTier` (`free` | `cargo_partner`), `serviceRegions`, `servicesOffered`, `freightModes`, `addresses` (branches & warehouses), `businessHours`, `announcements`, `contacts` (phones, WhatsApp, Viber, Facebook, email), `volumetricRule`, `warehouseLabelingSteps`, `acceptedCargo`, `restrictedCargo`.

### Users (`User`)
Platform user profiles with role-based permissions (`user` | `admin`).

---

## 3. REST API Specification

All API endpoints are served from the Node.js backend. Authenticated requests require a Bearer token in the `Authorization` header.

### 3.1 Trips Endpoints
- `GET /api/trips` — Retrieve all active and completed trip posts.
- `POST /api/trips` — Create or publish a new trip post. (Auth required).
- `PATCH /api/trips/:id` — Update or toggle trip status (`active`, `fully_booked`, `completed`). (Owner or Admin).
- `DELETE /api/trips/:id` — Remove a trip listing. (Owner or Admin).

### 3.2 Cargo Partners Endpoints
- `GET /api/partners` — List all published cargo service partners.
- `POST /api/partners` — Create a new cargo partner. (Admin).
- `PATCH /api/partners/:id` — Update cargo partner details. (Partner owner or Admin).
- `DELETE /api/partners/:id` — Delete a cargo partner. (Admin).

### 3.3 Cargo Service Authentication (`/api/cargo/*`)
- `POST /api/cargo/register` — Register a new independent cargo service account.
- `POST /api/cargo/login` — Authenticate a cargo partner account.
- `GET /api/cargo/me` — Retrieve signed-in cargo service profile.
- `PATCH /api/cargo/me` — Update signed-in cargo service details.
- `POST /api/cargo/password` — Update cargo account password.

### 3.4 Admin Console (`/api/admin/*`)
- `POST /api/admin/login` — Authenticate platform administrator credentials.
- `GET /api/admin/users` — List all registered users.
- `POST /api/admin/users` — Create/provision new user account.
- `GET /api/admin/cargo-credentials` — View managed cargo logins and subscription tiers.
- `PUT /api/admin/partners/:id/credentials` — Update partner login hash and subscription tier.

---

## 4. Security & Compliance
- **Input Sanitization:** Strict schema validation and XSS neutralization on all incoming payloads (`server/security.ts`).
- **Rate Limiting:** Token-bucket rate limiting per IP on all write and authentication routes.
- **Firestore Security Rules:** Role-based access control enforcing public read for catalog items and restricted write access for authenticated owners and administrators (`firestore.rules`).
