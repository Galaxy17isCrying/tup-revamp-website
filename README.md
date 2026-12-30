PLEASE READ CAREFULLY


# Coding University website (redesign prototype)

React 18, Vite, JavaScript, HTML and CSS on the frontend. Node.js and Express on the backend. Nodemon restarts the API during development.

- `frontend/src/` contains the React application and components.
- `frontend/site.css` contains the shared styles.
- `frontend/images/` contains static images.
- `backend/` contains Express routes and YAML content loading.
- `data/*.yml` is shared site content consumed by the backend. `data/standings.yml` contains the editable university standings.
- `backend/server.mjs` serves `/api/*` and, in production, the Vite build in `dist/`.

## Run
Needs Node 20.11 or newer.
```bash
npm install
npm run dev      # React: http://localhost:5173, Express API: http://localhost:4567
npm run build    # optimized Vite site in dist/
npm start        # production server for dist/ and /api/*
```

## Database (faculties, students, student profiles, staff, subjects, grades)
Everything below the public pages uses MySQL.

For a fresh development database only, create all tables and seed demo data:
```bash
mysql -u root -p < database/schema.sql   # DEV RESET: drops and recreates every table
npm run db:seed
```

To bring an existing or partial database up to the current schema without dropping tables or records, run the additive migration and then seed the demo data:
```bash
npm run db:migrate
npm run db:seed
```
The migration creates missing tables and adds missing columns, including staff MFA and shared login rate-limit storage. It does not drop existing tables or records. Existing staff sessions are revoked once when the MFA column is first added. `npm run db:seed` creates or refreshes the local demo accounts and curriculum. For databases that already have `staff` and `subjects`, `mysql -u root -p chupi_uni < database/faculties.sql` is also available as a focused faculty-only migration.

### Separate library database

The library uses its own MySQL database/schema and separate runtime credentials. Its catalog, copy inventory, circulation records, learning-resource metadata, personal saved-resource state, librarian accounts, sessions and audit log are not stored in `chupi_uni`. Student identity is checked against the existing student session; the library database stores only the student ID and name needed to process a reservation and keep student-owned library data. Configure `LIBRARY_DB_HOST` (defaults to `DB_HOST`), `LIBRARY_DB_PORT` (defaults to `DB_PORT`), `LIBRARY_DB_NAME`, `LIBRARY_DB_USER` and `LIBRARY_DB_PASSWORD`. These must be dedicated library credentials, not the main university database user. Set `LIBRARY_DB_SSL_CA` for TLS; self-signed TLS is allowed only for a local development database with `LIBRARY_DB_SSL_ACCEPT_SELF_SIGNED=true`.

Create the library schema and two database users out-of-band with a database administrator. Keep the application account limited to data operations; use a different migration account for schema changes and seeding. The additive library migration creates the `library_saved_books` table used by the student book list:

```sql
CREATE DATABASE chupi_library CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'chupi_library_app'@'app-host' IDENTIFIED BY 'use-a-unique-secret';
GRANT SELECT, INSERT, UPDATE, DELETE ON chupi_library.* TO 'chupi_library_app'@'app-host';
CREATE USER 'chupi_library_migrator'@'admin-host' IDENTIFIED BY 'use-another-unique-secret';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON chupi_library.* TO 'chupi_library_migrator'@'admin-host';
```

Set the runtime user's `LIBRARY_DB_USER` and `LIBRARY_DB_PASSWORD`; set `LIBRARY_MIGRATION_DB_USER` and `LIBRARY_MIGRATION_DB_PASSWORD` only in the trusted migration environment. Then create the library tables and sample catalog:

```bash
npm run db:migrate:library
```

Before seeding, set `LIBRARY_SEED_ADMIN_USERNAME`, `LIBRARY_SEED_ADMIN_NAME` and a unique `LIBRARY_SEED_ADMIN_PASSWORD` (12+ characters with uppercase, lowercase, a number and a symbol), then run:

```bash
npm run db:seed:library
```

The seed creates sample book titles, default resource categories, and the initial library administrator only if that username is not already present. It does not create sample learning materials. Do not reuse a university password or commit these environment values. The public catalog is at `/library.html`; students can browse and preview published materials without signing in, and sign in to reserve a physical book or use saved resources, saved books, collections, and reading progress. Book results open an in-site details page; campus records show copy availability and may be reserved, while external Open Library records remain non-rentable. The web-search tab links to Google Scholar, Google Books, and WorldCat. Library staff sign in at `/library-access.html`.

Library roles are separate from university staff roles. A **Librarian** can process pickup/return, manage physical copy counts, view active loans, and submit or edit learning resources for review. A **Library administrator** can also manage catalog titles, approve/publish resources, manage categories and subjects, archive resources, and create/disable library accounts. Role checks are enforced by the API, accounts use hashed passwords and separate HttpOnly sessions, sign-ins are rate-limited, and circulation and administrative actions are recorded in the library audit log. A reservation immediately holds one available copy; library staff confirms pickup, with a 14-day due date recorded on the reservation.

Learning-resource metadata, taxonomy, favorites, recently accessed items, reading progress, and personal collections use the separate library database. Resource files are stored outside the application directory; set `LIBRARY_UPLOAD_DIRECTORY` to a persistent private directory for deployments. Uploads are limited to 25 MB and allow PDF, text, PNG, JPEG, WebP, DOCX, PPTX, and XLSX files. Uploaded resources remain in `pending_review` until a library administrator publishes them. The file type and signature are checked, and only published files are available to students.

Library database access is encapsulated in separate `LibraryRepository` and `LibraryResourceRepository` classes with corresponding service layers; the existing university data layer is unchanged.

When the campus library database is unavailable, the Bookshelf can still show public discovery results from the Open Library Search API. This human-facing catalog API does not require an API key; results are explicitly marked as external and cannot be reserved as campus copies. Requests are cached and throttled, and `OPEN_LIBRARY_CONTACT_EMAIL` may be set to identify the application to Open Library.

The messaging feature uses the `message_threads`, `messages` and `student_message_drafts` tables, created by `npm run db:migrate`. Students can message teachers, deans and the registrar, save drafts, and manage inbox/sent/trash folders. Staff accounts can read, reply to, and manage their own conversations in the Messages tab. Student/staff ownership is checked by the API; moving to Trash or deleting a conversation is scoped to the current account, so one participant cannot erase the other participant's messages.

The Profile tab stores personal, family, educational and employment information separately in `student_profiles`. Private profile photos are stored in `student_profile_photos` and served only to the authenticated student; JPEG, PNG and WebP uploads are limited to 2 MB. The account name and birth date remain tied to the student record, with no separate first/last/middle-initial or Facebook fields.

The local `.env` file is git-ignored; configure `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` and `DB_NAME` there for your MySQL server. Set `DB_SSL_CA` to the trusted MySQL CA certificate path when the server uses TLS. For a local-only development MySQL server with a self-signed certificate, `DB_SSL_ACCEPT_SELF_SIGNED=true` enables TLS without certificate verification; it is rejected for production and non-loopback hosts. Prefer `DB_SSL_CA` when available. Do not commit credentials. The database is still named `chupi_uni`; rename it in `schema.sql`, `.env` and the two `DB_NAME` fallbacks if you want. The `staff` schema constrains which roles can have a college and allows at most one dean per college.

The seed creates the faculty records from `data/colleges.yml`, a sample BSIT curriculum (1st to 4th year, 2 semesters each, `scripts/curriculum.mjs`), eight students, and staff. Staff and subjects reference the `faculties` table; the registrar has no faculty assignment, while each dean is assigned to one faculty. Students 1st to 4th year have finished earlier semesters with grades; the current semester (`data/term.yml`) is enrolled and ungraded.

### Authentication and API protections
- Student and staff sessions use random server-side tokens stored as hashes in MySQL. Cookies are `HttpOnly`, `SameSite=Strict`, and `Secure` when `NODE_ENV=production`; use HTTPS in production.
- API responses are not cached, JSON bodies are limited to 32 KB, and API traffic is limited to 120 requests per minute per client IP.
- Student, applicant, university-staff and library-staff sign-in attempts are counted in MySQL and limited to 10 attempts per 15 minutes per client IP across API instances. Staff authenticator verification has a separate shared 10-attempt limit. Password changes are limited to 5 attempts per 15 minutes per process.
- Helmet sets security headers and a content security policy. API CORS allows same-origin requests plus explicitly configured `CORS_ORIGINS` (for example, `https://portal.example.edu,https://www.example.edu`); production entries must be HTTPS origins. Development also allows loopback Vite ports 5173–5180. Library API traffic is limited to 60 requests per minute, physical reservations to 12 per hour, and resource uploads to 20 per hour per client IP.
- Login limits use the shared MySQL `request_rate_limits` store, including across API instances. Run `npm run db:migrate` before starting the updated server. The remaining general API and feature limits use in-memory counters and are per process.
- University staff must enroll in authenticator-based MFA at their next login. Generate a base64 32-byte `STAFF_MFA_ENCRYPTION_KEY` with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` and set it in the server environment. Use the same key on every API instance and keep it stable; losing it requires staff to re-enroll. Keep server clocks synchronized for TOTP codes. MFA recovery codes are shown once. UITC can reset another staff member's MFA, which signs them out and requires re-enrollment.
- Staff accounts created or reset with a temporary password must change it before using the portal. Existing staff sessions are revoked when the MFA migration is first applied.
- If the app is behind a trusted reverse proxy, set `TRUST_PROXY_HOPS` to the exact number of proxy hops (for example, `1` for one proxy). Leave it unset when accessing the app directly.

For staff portal testing, use the seeded registrar account: `REG-001` / `Staff#Test2026` at `/staff-access.html`. The same seed also creates a dean account for each faculty.

| Who | Sign in at | Username | Password |
|---|---|---|---|
| Registrar | `/staff-access.html` | `REG-001` | `Staff#Test2026` |
| Dean of each college | `/staff-access.html` | `DEAN-CIT`, `DEAN-COE`, `DEAN-COS`, `DEAN-CIE`, `DEAN-CAFA`, `DEAN-CLA` | `Staff#Test2026` |
| Teachers | `/staff-access.html` | `TCH-101` to `TCH-106` (CIT), `TCH-201` to `TCH-203` (CLA), `TCH-301` (COS) | `Staff#Test2026` |
| UITC (IT support) | `/staff-access.html` | `UITC-001` | `Staff#Test2026` |
| Applicants | `/applicant-access.html` | `AP-2026-0148` to `AP-2026-0152` | `Applicant123` |
| Students | `/student-access.html` | `CUT-26-1234` to `CUT-26-1241` (1st-year: 1234, 1235; 2nd: 1236, 1237; 3rd: 1238, 1239; 4th: 1240, 1241) | `Student123` |

Student birthdates: 1234 `2004-01-15`, 1235 `2004-03-22`, 1236 `2003-07-09`, 1237 `2004-11-02`, 1238 `2003-05-18`, 1239 `2004-09-27`, 1240 `2003-12-06`, 1241 `2004-06-11`. These accounts are for local testing only.

### Roles
- **Registrar**: adds subjects for any college, opens sections (day, time, room, teacher), creates deans (one per college) and teachers, creates students, and enrolls students in sections.
- **Dean**: adds subjects and sections for their own college only, creates teachers for their college, and assigns teachers to sections.
- **Teacher**: sees their sections for the current semester, the class list, and enters grades (1.00-3.00, 5.00, INC, DRP). Students see saved grades right away in the Grades tab.
- **Student**: Schedule (Monday to Sunday; Sunday shows only when there is a Sunday class such as 1st-year NSTP), Grades (1st to 4th year, each semester, weighted average), Profile, Messages, Library and Password.

Sections cannot overlap for the same teacher, room or section name, and a student cannot be enrolled in two overlapping sections.

To start a new semester, edit `data/term.yml`, then open that semester's sections as registrar or dean.

Run the backend tests with `npm test`.

## Layout
- `data/*.yml`: all page content (nav, audience picker, advisory, announcements, calendar, news, colleges, campuses, stats)
- `frontend/src/App.jsx`: API loading and page routing
- `frontend/src/components/HomePage.jsx`: home page composition
- `frontend/src/components/StudentAccessPage.jsx`: student sign-in; `PortalPage.jsx`: student portal; `LibraryPage.jsx` and `components/library/`: public library discovery and student resource tools
- `frontend/src/components/library/ResourceManagement.jsx`: librarian resource uploads, review, and taxonomy management
- `frontend/src/components/StudentProfile.jsx`: student personal, family, education and employment profile
- `frontend/src/components/AcademicCalendarPage.jsx`: student calendar month view and selected-day agenda
- `frontend/src/components/NewsCarousel.jsx`, `NewsArticlePage.jsx`: latest-news slider and article pages
- `frontend/src/components/StaffAccessPage.jsx`: staff sign-in; `StaffPage.jsx`: portal shell (role tabs, sections, subjects, accounts); `staff/`: dashboards, teaching, review, students, admissions, UITC panels; `HelpDesk.jsx`: IT tickets; `StudentExtras.jsx`: student overview, enrollment, requests, graduation
- `frontend/src/components/Messages.jsx`: student and staff messaging UI
- `backend/student-messages.mjs`, `backend/staff-messages.mjs`, `backend/message-service.mjs`: authenticated messaging routes and shared thread operations
- `backend/student-profile.mjs`: authenticated student profile and private profile-photo routes
- `backend/staff.mjs`: university staff API (roles, subjects, sections, accounts, enrollment, grading); `backend/auth.mjs`: password and session helpers
- `backend/library/`: isolated library database pool, repository/service layer, staff auth and API routes
- `frontend/src/components/SiteLayout.jsx`: shared header, footer and layout
- `frontend/src/components/Ui.jsx`: clocks, theme, search, audience picker, advisory and calendar
- `frontend/site.css`: design tokens (CSS variables, light and dark) and all styles
- `frontend/js/islands.jsx`: React islands (ManilaClock, ThemeToggle, MenuButton, Search, AudiencePicker, AdvisoryBanner, AcademicCalendar, StudentLogin). `main.jsx` mounts any element with `data-island="Name"` and passes props from `data-props`. Each island's server-rendered fallback is what shows without JavaScript.
- `frontend/images/`: copied to `dist/images/`

## Where to edit what
| Thing | File |
|---|---|
| "I'm a…" picker (Applicant, Student, Faculty, Staff) | `data/audiences.yml` (icons live in `data/icons.yml`) |
| Advisory banner under the header (hides after `until`) | `data/advisory.yml` (delete the file for none) |
| Academic calendar, "Next/Now" line and progress bar | `data/calendar.yml` (`start` and `end` as YYYY-MM-DD) |
| Student portal month calendar and daily agenda | `data/calendar.yml` and `frontend/src/components/AcademicCalendarPage.jsx` |
| Latest-news cards and article text | `data/news.yml` (`body`, illustrative `quotes`, optional `playerSpotlight`, `seasonRecord`, `standingsTable`, `standingsImage`, and `formationImage`) |
| University football standings | Registrar or UITC staff portal, **Standings** tab. University records determine played and points; logos reference individual image files under `frontend/images/`. |
| Header menu and its dropdown panels | `data/nav.yml` |
| Hero photo (replaces the drawing) | `data/site.yml` + a file in `frontend/images/` |
| News thumbnails | add `image: file.jpg` to an item in `data/news.yml` |

The hero search looks through every picker link and every college (`searchIndex` in `frontend/src/components/HomePage.jsx`).
Items marked "sample" in the YAML files are placeholders to confirm with the owning offices.

## Links
Most links are static `#` placeholders. The Library links open the public `library.html` catalog; student sign-in is required for physical reservations and personal library features. Separate library staff sign-in is at `library-access.html`. Real URLs go in the `url:` fields of `data/*.yml`; shared React layout links are in `frontend/src/components/SiteLayout.jsx`.
The Students access sign-in is a prototype: it validates the fields but sends nothing.

## Branding
Brand colors (`--brand` `#7b1126`, `--gold` `#e3a72b`) are assumed from the current site. Replace with official values and the real logo (the "CU" monogram in `header()` is a placeholder).

## Portal workflows

- **Grade sheets**: the teacher saves grades and submits the sheet; the dean approves or returns it; the registrar finalizes (or reopens). Students still see saved grades right away. A section's `grade_sheets` row is created on demand; no row means open.
- **Admissions**: the registrar schedules the exam, records scores, verifies uploaded documents (PDF/JPEG/PNG up to 2 MB, stored in the database) and admits qualified applicants, which creates the student record and shows a one-time temporary password.
- **Graduation**: a fourth-year with nothing outstanding applies; the dean endorses; the registrar approves. Honors are projected from the weighted average.
- **UITC**: ticket queue, account search with password reset, disable/enable and sign-out-everywhere, system health and an audit log. Students and staff file tickets from their IT Help tab.
- **Library**: students browse published learning resources by category, subject, file type and keyword; preview/download files; save favorites, collections and reading progress; browse an alphabetical physical bookshelf; open listed online copies or search the web; reserve available campus copies after student sign-in and confirmation of the 14-day loan period and late-return policy notice. The reservation flow returns students from sign-in to the selected book; due dates and loan numbers appear in their library account. Late-return penalties are governed by university policy and are not represented as a fixed fee in the app. Library staff manage resource submissions, reservations, checkouts, returns and copy counts; administrators publish/archive resources and manage categories, subjects, catalog/accounts in a separate database.
- `npm run db:migrate` adds the new tables and columns to an existing database, including the `uitc` staff role. Existing students are assigned to the CIT college if their program is Information Technology; check others in the registrar's Students tab.
=======
We need to revamp the enrtire, tup website, for fun and compare


use following languanges:

CSS, HTML, react,js, nodemon, SQL, node.js and js



backend security: cookies, ratelimiting, auth


sql security: hasing, crypt

UI, UX: must be better than the TUP old website, follow the website and make it better


Graphics: Student Friendly as possible, with map
>>>>>>> fb819941054007451a973b3f99fac3933fcae616
