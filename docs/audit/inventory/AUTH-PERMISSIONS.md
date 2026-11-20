# Authentication and Permissions — Inventory (MSP-IVS)

Revision audited: `50470b0` on `main`. Controller paths are relative to `app/Http/Controllers/`.

## 1. Summary

- Two separate login realms, both Laravel **session** guards: `web` (staff, `users` table) and `technician` (`technicians` table). CONFIRMED (`config/auth.php` guards `web`, `technician`).
- Authorization is a single `role:` middleware that checks `users.role` against a list. No policies, gates, or permissions table. CONFIRMED (`app/Http/Middleware/RoleMiddleware.php:16-30`; `app/Providers/AuthServiceProvider.php:15-25` empty).
- Many write endpoints have **no role check**, including ones that write or delete in PMS and CRM. The `/reports/*` role restriction is **not applied** due to a routing mistake. CONFIRMED (§3.4).
- **No SSO.** Inventory neither issues nor accepts SSO tokens and never calls the CRM. CONFIRMED (§4).
- **No API keys.** Sanctum is installed but issues no tokens. CONFIRMED (§5).
- Staff and CRM identities are linked only by a manually chosen `users.crm_user_id`. CONFIRMED (`UserController.php:26-39,54`).

## 2. Login, logout, session

### 2.1 Staff (`web` guard)

| Item | Finding | Evidence | Label |
|---|---|---|---|
| Login form | `GET /login` renders `Auth/Login` | `Auth/AuthenticatedSessionController.php:20-26` | CONFIRMED |
| Credential field | One `login` field: email if it validates as email, else username | `app/Http/Requests/Auth/LoginRequest.php:45-51` | CONFIRMED |
| Remember me | `remember` boolean supported | `LoginRequest.php:54` | CONFIRMED |
| Rate limit | 5 failed attempts per `lower(login)|ip`, then lockout | `LoginRequest.php:89-113` | CONFIRMED |
| Inactive users | Logged out right after a successful password check; error shown | `LoginRequest.php:64-79` | CONFIRMED |
| Post-login redirect | `role === 'Partner'` **or** `partner_id` not null → `/monitoring`; else intended/`/dashboard` | `Auth/AuthenticatedSessionController.php:37-42` | CONFIRMED |
| Side effect | `UserController` requires `partner_id` for every user (`'required|exists:partners,id'`), so every user created through the UI has a partner and is sent to Monitoring, not Dashboard | `UserController.php:53,76` + above | CONFIRMED (code) / INFERRED (observed behaviour) |
| Logout | `POST /logout`: logout `web`, invalidate session, regenerate CSRF | `Auth/AuthenticatedSessionController.php:48-57` | CONFIRMED |
| Session store | `file` driver, 120 min, `http_only`, `same_site=lax`, `encrypt=false`, `secure` from env | `config/session.php:21,34,49,171,184,199` | CONFIRMED |
| Registration | Routes commented out | `routes/auth.php:15-18` | CONFIRMED |
| Email verification | `verified` middleware on `/dashboard`, but `User` does not implement `MustVerifyEmail` (import commented), so it never blocks | `routes/web.php:64`; `app/Models/User.php:5,11` | CONFIRMED |

### 2.2 Technician (`technician` guard)

| Item | Finding | Evidence | Label |
|---|---|---|---|
| Login | `POST /technician/login`, email or username | `Auth/TechnicianAuthController.php:19-50` | CONFIRMED |
| Rate limit | **None** (no throttle, no RateLimiter) | same file; `routes/technician_auth.php:13-16` | CONFIRMED |
| Status check | **None** — inactive technicians can log in | `TechnicianAuthController.php:40` (no status condition) | CONFIRMED |
| Logout | Logs out technician guard and **invalidates the whole session**, which also ends a staff login in the same browser | `TechnicianAuthController.php:55-58` | CONFIRMED (code) / INFERRED (cross-guard effect) |
| Unauthenticated redirect | `/technician/*` → technician login; else `/login` | `app/Http/Middleware/Authenticate.php:17-31` | CONFIRMED |

### 2.3 User model and provisioning

| Item | Finding | Evidence | Label |
|---|---|---|---|
| Staff user model | `users`: username, email, bcrypt password (`hashed` cast), role, status, partner_id, crm_user_id | `app/Models/User.php:20-52` | CONFIRMED |
| Who creates staff users | Admin only, via `/manage/users` | `routes/web.php:137-142`; `UserController.php:41-62` | CONFIRMED |
| CRM link | Admin picks a CRM user from `GET /manage/crm-users` (reads CRM `users`) and stores its id in `crm_user_id`. No uniqueness or existence check (`nullable|integer`) | `UserController.php:26-39,54` | CONFIRMED |
| Technician model | `technicians` (separate authenticatable) | `app/Models/Technician.php` | CONFIRMED |
| Who creates technicians | Admin, Dispatch via `/manage/technicians` | `routes/web.php:123-126` | CONFIRMED |
| Technician credentials | `username = lowercase(first_name + last_name)` without spaces; **password = same string** | `TechnicianController.php:42-46` | CONFIRMED |
| Username uniqueness | Not validated for technicians | `TechnicianController.php:32-39` | CONFIRMED |

### 2.4 Password management

| Item | Finding | Evidence | Label |
|---|---|---|---|
| Hashing | bcrypt via `Hash::make` + `hashed` cast | `UserController.php:57`; `User.php:51` | CONFIRMED |
| Min length | 8 on admin create/update | `UserController.php:48,71` | CONFIRMED |
| Reset | Breeze email reset for staff (`password_reset_tokens`, 60 min) | `routes/auth.php:25-35`; `config/auth.php` passwords | CONFIRMED |
| Self-change | `PUT /password` | `routes/auth.php:55` | CONFIRMED |
| Technician reset / change | None | — | CONFIRMED |
| Forced change on first login | None | — | CONFIRMED |
| Self-delete | Any staff user can delete their own account (`DELETE /profile`) | `ProfileController.php:46-62` | CONFIRMED |

## 3. Authorization model

### 3.1 Roles

| Realm | Role | Defined at | Label |
|---|---|---|---|
| Staff | `Admin`, `Warehouse`, `Dispatch`, `BC Officer`, `CX`, `Partner`, `Viewer` | `UserController.php:51` | CONFIRMED |
| Technician | `Technician` (role column not used for authorization) | `TechnicianController.php:47` | CONFIRMED |

### 3.2 Permission layers

| Layer | Mechanism | Evidence | Label |
|---|---|---|---|
| 1. Authentication | `auth` / `auth:technician` / `auth:web,technician` | `routes/web.php:66,310`; `routes/technician_auth.php:19` | CONFIRMED |
| 2. Role | `role:A,B` → `in_array($user->role, $roles)` else 403 | `RoleMiddleware.php:24-27` | CONFIRMED |
| 3. Partner data scoping | Inline `if role === 'Partner' where partner_id = user.partner_id` in two Monitoring queries only | `MonitoringController.php:87-94,427-435` | CONFIRMED |
| 4. Technician ownership | Inline `technician_id = auth('technician')->id()` for declarations; leader/member filter for daily JOs | `TechDeclarationController.php`; `TechDailyJoController.php:46-51` | CONFIRMED |
| 5. Frontend menu | Role arrays in layout | `resources/js/Layouts/AuthenticatedLayout.tsx:96-290` | CONFIRMED |

### 3.3 Role × module matrix (backend, effective)

✓ = allowed by route middleware. "auth" = any logged-in staff user, including CX, Partner, Viewer.

| Module | Admin | Warehouse | Dispatch | BC Officer | Viewer | CX | Partner | Evidence |
|---|---|---|---|---|---|---|---|---|
| Dashboard page | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ | `routes/web.php:64` |
| Dashboard data `/data/dashboard/*` | auth | auth | auth | auth | auth | auth | auth | `routes/web.php:226-264` |
| Monitoring (read + sequence writes + call logs) | auth | auth | auth | auth | auth | auth | auth (2 of 4 lists scoped) | `routes/web.php:71-90` |
| Units, categories, locations, materials, serials, reels, tools | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | `routes/web.php:93-121` |
| Technicians, teams, partners | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | `routes/web.php:123-135` |
| Users, CRM users | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | `routes/web.php:137-142` |
| Dispatched / JO edit / OSP / For-dispatch CRM & PMS / NAP audit page | ✓ | ✗ | ✓ | ✗ | ✗ | ✗ | ✗ | `routes/web.php:146-166` |
| NAP audit **API** (create/update/delete) | auth | auth | auth | auth | auth | auth | auth | `routes/web.php:298-305` |
| Usage, PMS usage, modem pull-out | ✓ | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | `routes/web.php:168-175` |
| Transfer, delivery | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ | `routes/web.php:177-185` |
| Terminated subscriber | ✓ | ✗ | ✗ | ✓ | ✗ | ✗ | ✗ | `routes/web.php:187-190` |
| Reports (intended Admin/Warehouse/Dispatch/Viewer) | auth | auth | auth | auth | auth | auth | auth | `routes/web.php:193-223` (middleware not applied) |
| Subscriber add/edit, JO export, SAR PDF, attachments, bulk ZIP | auth | auth | auth | auth | auth | auth | auth | `routes/web.php:267-306` |
| Profile | auth | auth | auth | auth | auth | auth | auth | `routes/web.php:67-69` |

### 3.4 Backend route-protection sweep: write endpoints with NO role check

Every route below changes data and requires only a logged-in session. CONFIRMED from `routes/web.php` and `routes/technician_auth.php`.

| Method | Path | Effect | Handler | Severity |
|---|---|---|---|---|
| POST | `/monitoring/add-call-log` | Inserts into **CRM** `dispatch_call_logs` | `CallLogController.php:10` | High |
| POST | `/monitoring/update-muni-group` | Changes dispatch grouping | `MonitoringController.php:257` | Medium |
| POST | `/monitoring/update-sequence` | Changes dispatch order | `MonitoringController.php:291` | Medium |
| POST | `/monitoring/reset-muni-group` | Resets grouping | `MonitoringController.php:331` | Medium |
| POST | `/monitoring/update-dispatched-sequence` | Changes daily order | `MonitoringController.php:782` | Medium |
| POST | `/api/subscribers/add` | Creates local subscriber | `SubscriberController.php:45` | Medium |
| POST | `/api/subscribers/edit/{id}` | Renames subscriber / changes account no. | `SubscriberController.php:78` | Medium |
| POST | `/api/nap-ports/bulk-audit` | Creates **PMS** JO + local JO, writes PMS port details/audits | `PmsNapPortController.php:182` | High |
| POST | `/api/nap-ports/single-update` | Writes **PMS** port detail + audit | `PmsNapPortController.php:511` | High |
| DELETE | `/api/nap-ports/audit/{joId}` | Deletes **any** local JO by id (no type check), its log, PMS audits, and PMS JO | `PmsNapPortController.php:597-641` | High |
| POST | `/api/nap-ports/add` | Creates **PMS** NAP port | `PmsNapPortController.php:643` | High |
| PATCH/DELETE | `/profile` | Own profile / self-delete | `ProfileController.php:30,46` | Low (by design) |
| POST | `/technician/declarations` | Own declaration | `TechDeclarationController.php:36` | Low (scoped) |
| DELETE | `/technician/declarations/{id}` | Own declaration | `TechDeclarationController.php:139` | Low (scoped) |
| POST | `/technician/sar/{jo_id}` | Create/overwrite SAR for **any** JO id | `SarController.php:30` | Medium |

POST endpoints that only read/export with no role check: `/monitoring/dispatch-sequence/export`, `/api/job-orders/bulk-zip`, `/api/job-orders/export`, `/api/job-orders/sar/bulk-download`. CONFIRMED.

Read endpoints exposing sensitive data with no role check: all `/reports/*` exports, `/data/dashboard/*`, `/api/crm-subscribers/search` (CRM subscriber names/account numbers), `/api/job-orders/{id}/raw`, `/api/attachments/view/{filename}`. CONFIRMED.

### 3.5 Frontend route gating

| Finding | Evidence | Label |
|---|---|---|
| Menu items hidden by role arrays; desktop and mobile duplicated | `AuthenticatedLayout.tsx:96-290`, `381-492` | CONFIRMED |
| Menu and backend disagree: BC Officer may open `/dashboard` (route) but has no menu entry; Viewer can download reports (backend) but has no Reports menu | `AuthenticatedLayout.tsx:96,216`; `routes/web.php:64,223` | CONFIRMED |
| Hiding a menu item is the only "control" for: reports for CX/Partner/BC Officer; NAP audit API for non-Dispatch roles; call logs for Viewer | §3.4 | CONFIRMED |
| No client-side route guard component | grep of `resources/js` | CONFIRMED |

## 4. SSO

| Question | Finding | Label |
|---|---|---|
| Does Inventory call CRM `/api/sso/validate-token`? | No. No HTTP client usage anywhere in `app/` (no `Http::`, Guzzle, curl). No string `sso` or `validate-token` in `app/`, `routes/`, `config/`, `resources/js/` | CONFIRMED |
| Does Inventory issue SSO tokens? | No route, controller, or model for it | CONFIRMED |
| Does Inventory accept SSO tokens? | No middleware or guard for it; only `session` drivers | CONFIRMED (`config/auth.php`) |
| `sso_tokens` table | Listed as an orphan live table in `docs/system-reference.md:174`; not referenced by code | UNKNOWN (live DB) / CONFIRMED (no code) |
| Full flow | Users log in to Inventory separately with Inventory credentials. The only identity link is `users.crm_user_id`, used to attribute CRM call logs | CONFIRMED (`CallLogController.php:24,39`) |

## 5. API keys

- No API-key middleware, no key env var, no `X-API-Key` handling. CONFIRMED (grep for `api_key`, `x-api-key`, `apikey`, `bearer` in `app/ routes/ config/services.php resources/js` returns nothing relevant).
- Inventory does **not** call the CRM's API-key-protected job-order endpoint. It writes CRM rows directly over PostgreSQL. CONFIRMED.
- Sanctum: `HasApiTokens` on `User` (`app/Models/User.php:13`), one route `GET /api/user` (`routes/api.php:17`), no token issuance. `EnsureFrontendRequestsAreStateful` is commented out (`app/Http/Kernel.php:44`). CONFIRMED.

## 6. Other security controls

| Control | Finding | Evidence | Label |
|---|---|---|---|
| CSRF | On for all web routes; no exclusions | `VerifyCsrfToken.php:14-16` | CONFIRMED |
| CORS | `paths: api/*`, `allowed_origins: *`, `supports_credentials: false` | `config/cors.php` | CONFIRMED. Session-auth `/api/*` routes match this path. Without credentials support, cross-site cookie reads are blocked by browsers (INFERRED low risk) |
| Rate limiting | Staff login (5/key), email verify (6/min), `api` group 60/min. Nothing on technician login or on heavy exports | `LoginRequest.php:91`; `routes/auth.php:43,47`; `RouteServiceProvider.php:27-29` | CONFIRMED |
| Trusted proxies | `*` | `TrustProxies.php:15` | CONFIRMED |
| Input validation | Present on many writes; **absent** on `bulkUpdateJO`, `syncFromCrm`, `syncFromPms`, `updatePms` (no `validate()` call; manual checks only) | `JobOrderController.php:871-892`; `ForDispatchCrmController.php:268-279`; `ForDispatchPmsController.php:51-60` | CONFIRMED |
| SQL injection | Raw SQL uses bindings in CRM queue (`ForDispatchCrmController.php:206-223`). `JobOrderController.php:2372` interpolates `$idsStr` built from DB integer `cct_jo_id` values | INFERRED low risk |
| Output escaping | React escapes by default; XSS test exists for declarations | `tests/e2e/declarations.spec.ts` | CONFIRMED |
| File upload validation | JO/usage/pull-out uploads have no type/size rule and keep the client file name | `JobOrderController.php:632-641`; `UsageController.php:88,176`; `PullOutController.php:25,78` | CONFIRMED |
| Path traversal | Route params `[^/]+`; Flysystem v3 rejects `..` outside root; tool attachments use `basename()` | `ToolController.php:135` | INFERRED safe |
| Error disclosure | Exception messages (and file/line) returned to client | `ForDispatchCrmController.php:623-628` | CONFIRMED |
| Debug | Local `.env` `APP_DEBUG=true`; production UNKNOWN | `.env` | CONFIRMED (local) |

## 7. Security risks (source-evidenced)

| # | Risk | Evidence | Label |
|---|---|---|---|
| S1 | Any logged-in staff user (incl. CX, Partner, Viewer) can create/modify/delete PMS NAP data and delete arbitrary local JOs via `/api/nap-ports/*` | §3.4 | CONFIRMED |
| S2 | Report role restriction silently not applied | `routes/web.php:193-223` | CONFIRMED |
| S3 | Partner-role users can see all partners' JOs in Pending/Not-encoded and JO History, and all reports/dashboard data | `MonitoringController.php:822,1006` (no partner filter) | CONFIRMED |
| S4 | Technician initial password equals username (derivable from name); no forced change; no login throttle; inactive technicians can log in | `TechnicianController.php:42-46`; `TechnicianAuthController.php:19-50` | CONFIRMED |
| S5 | Any technician can open/overwrite the SAR of any JO by id | `SarController.php:15-30` | CONFIRMED |
| S6 | Inventory holds CRM DB credentials with write and delete rights; a bug or compromised account in Inventory can delete CRM job orders | `JobOrderController.php:1203-1205,1769` | CONFIRMED |
| S7 | Upload overwrite: two JOs uploading `photo.jpg` share one file; deleting from one JO removes the other's evidence | `JobOrderController.php:622,634-641` | CONFIRMED |
| S8 | Exception internals returned to browser | §6 | CONFIRMED |
| S9 | Technician logout destroys the shared session, including staff login | `TechnicianAuthController.php:57` | INFERRED |

## 8. Test coverage of authorization

| Area | Coverage | Evidence | Label |
|---|---|---|---|
| Staff login/logout, password reset/update, profile | Breeze Pest tests (stock) | `tests/Feature/Auth/*`, `tests/Feature/ProfileTest.php` | CONFIRMED |
| Role middleware | None | — | CONFIRMED |
| Partner scoping | None | — | CONFIRMED |
| Technician login + declaration ownership | Playwright: cross-technician isolation, deletion rules | `tests/e2e/declarations.spec.ts` | CONFIRMED |
| SAR ownership | None | — | CONFIRMED |
| Staff login test vs current login | `AuthenticationTest` posts `email` (`tests/Feature/Auth/AuthenticationTest.php:15-16`) but `LoginRequest` requires `login` (`LoginRequest.php:30`). Expected to fail; not run | INFERRED |
