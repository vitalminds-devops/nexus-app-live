# Authentication and Authorization

[← Back to README](README.md)

## 1. Summary

| Aspect | Implementation | Label |
|---|---|---|
| Credential | Email **or** username, plus a password hashed with bcryptjs (cost 10; cost 12 for the seed) | CONFIRMED |
| Token | Stateless HS256 JWT (`jsonwebtoken`). Claims: `id, email, role, partner_id, firstName, lastName`. Default expiry 24h (`JWT_EXPIRES_IN`). No `iss`, `aud`, or `jti`. | CONFIRMED |
| Storage | `localStorage.token` and `localStorage.user`, plus a JS-set **non-HttpOnly** cookie `token` (8h, SameSite=Lax) that only Next `middleware.ts` reads | CONFIRMED |
| Transport | `Authorization: Bearer` on every API call | CONFIRMED |
| Refresh / revocation | None. The frontend `refreshToken()` calls a non-existent `/auth/refresh`. Logout is client-side only and does not clear the cookie. | CONFIRMED |
| Server-side freshness | `authenticate` **reloads role and partner from the DB on every request**, so role changes and deactivation take effect immediately on the API | CONFIRMED |
| Password reset | No forgot-password or email flow. Admins can set a password via `PUT /api/users/:id`. | CONFIRMED |
| MFA, lockout | None | CONFIRMED |

## 2. Login, logout, session

```mermaid
sequenceDiagram
  participant B as Browser (/login)
  participant API as Express /api/auth
  participant DB as PostgreSQL
  participant MW as Next middleware.ts
  B->>API: POST /login {email|username, password}
  API->>DB: SELECT users WHERE (email|username)=$1 AND is_active
  API->>API: bcrypt.compare
  API-->>B: {token (JWT 24h), user}
  B->>B: localStorage.token/user + document.cookie token (8h, not HttpOnly)
  B->>MW: GET /dashboard (cookie)
  MW->>MW: jwtVerify(cookie, JWT_SECRET or fallback) → role → hasRouteAccess
  B->>API: GET /api/... Authorization: Bearer
  API->>DB: reload user, partner, role_permissions
  API-->>B: data or 401/403
  Note over B: 401 → clear localStorage, redirect /login (cookie left in place)
```

### 2.1 Endpoints

| Endpoint | File | Auth |
|---|---|---|
| `POST /api/auth/login` | `server/controllers/authController.js:5-96` | none. Rate limiter **commented out** (`server/routes/authRoutes.js:4,10`). |
| `GET /api/auth/me` | `authController.js:98-131` | JWT |
| `POST /api/auth/logout` | `authController.js:133-141` | JWT (no-op) |

### 2.2 Login details

- **Generic error:** an unknown user and a wrong password both return "Invalid credentials" (`authController.js`). CONFIRMED
- **Timing difference:** an unknown user returns without running bcrypt, so response time can reveal which accounts exist. INFERRED
- **Case-sensitive email match:** login input is not lowercased, although emails are lowercased on create. INFERRED
- **Missing secret:** if `JWT_SECRET` is unset the backend returns 500. It has no fallback secret. CONFIRMED

### 2.3 Token verification (`server/middleware/auth.js:7-76`)

1. Requires the Bearer header (cookies are not accepted).
2. Runs `jwt.verify`. The token must have `id` and `role`.
3. Loads the user from `users WHERE id=$1 AND is_active=true`, joined to `partners` for `partner_name`. The token's role and partner claims are ignored.
4. Loads `deniedModules` from `role_permissions`. Returns 503 if that table is missing.
5. Applies the `apiRoleAllowed` URL policy, then the `isApiRequestDenied` module check.
6. Returns 401 with `{expired:true}` when the token has expired.

### 2.4 Frontend session handling

- **Login:** `src/app/login/page.tsx:96-116` writes the token to localStorage and sets the cookie.
- **API client:** `src/lib/api/client.ts:142-165` handles a 401 by clearing localStorage and hard-redirecting to `/login`. It also refuses to send non-auth requests when no token is present (`:200-213`).
- **Logout:** `src/hooks/useAuth.ts:67-83` clears localStorage. It does **not** call the API and does **not** clear the cookie.
- **Session-length mismatch:** the cookie lasts 8h and the JWT 24h, so the page gate expires before the API token does. INFERRED

### 2.5 User model

The `users` table (`server/db/migrations/msp_crm_schema.sql:2698-2720` plus `20260916_user_partners.sql`):

| Field | Meaning |
|---|---|
| `id` | serial PK, referenced by about 35 FKs across business tables |
| `username` | `firstname+lastname` lowercased with no spaces (`userController.js:83-90`). Nullable; the seeded admin has none. |
| `email` | NOT NULL, **not unique** in the schema dump |
| `password` | bcrypt hash |
| `role` | One of the 7 CHECK values. There is no role table. |
| `partner_id` | Single tenant (FK `partners`). NULL = organization-wide. Partner name "MYFI" = organization-wide. |
| `team_id` | Sales team. Required for Freelance Agents (`userController.js:160-166`). |
| `employment_type`, `step`, `destinations` | Agent type, TL/Step hierarchy, BC office assignment |
| `is_active` | Checked at login and on every request |

**Related identity records:**

| Record | Store | Can log in? | Notes |
|---|---|---|---|
| CRM user | `users` | Yes | |
| Freelance agent | `freelance_agents` | **No** | Separate table, linked to call cards via `freelance_id` |
| Freelance-agent user | `users` with `employment_type='Freelance Agent'` | Yes | A second representation of the same concept |
| Team | `teams` | No | Auto-created as "Team &lt;first_name&gt;" when a Full-Time Sales Agent is created (`userController.js:218-230`) |
| Partner / tenant | `partners` | No | Also kept as a legacy name in `job_orders.partners` |
| System principal | API-key pseudo-user `{id:0, role:'System'}` | API key only | Not in `users` |
| SSO subject | JWT claims sent to MSP-IVS | n/a | No `partner_id` in the payload |

### 2.6 Password management

| Mechanism | Rules | Evidence | Risk |
|---|---|---|---|
| Initial password on user creation | **Equals the username** (`firstname+lastname`), hashed, and returned in plaintext in the API response and UI. No forced change. | `server/controllers/userController.js:206-266`; `src/app/user-management/create/CreateUserForm.tsx:189-193,333-354` | **High.** CONFIRMED |
| Self change `PUT /api/users/:id/password` | Requires the current password. At least 8 characters, with upper, lower, and digit. Rate limited to 3/hour (in memory). | `userController.js:480-550`; `server/routes/userRoutes.js:40-47` | OK |
| Generic update `PUT /api/users/:id` with `password` | **No current-password check, no complexity rule, no rate limit.** Self-service is also allowed: a non-manager may update their own record. | `userController.js:365-398` | **High.** CONFIRMED |
| Admin reset UI | Edit modal, which only checks that the password is at least 6 characters | `src/app/user-management/edit/modal.tsx:198,225` | Medium |
| First admin | `npm run seed:admin`, development only, at least 12 characters | `server/db/first-admin.js` | Production provisioning is UNKNOWN |

## 3. Authorization model

### 3.1 Roles

The roles are `Admin`, `Sales Agent`, `Sales Admin`, `OMD`, `CX`, `BC Officer`, and `Dispatch`.

They are defined in **at least six places**:

1. The DB CHECK `users_role_check`.
2. The `role_permissions` seed.
3. `server/utils/roleRoutes.json`.
4. The `src/lib/rbac.ts` `UserRole` type.
5. Hardcoded arrays in `src/app/layout/Sidebar.tsx`.
6. Literal role lists in `authorize(...)` calls across about 25 route files.

Some role-like strings exist only in code:

- **`'Agent'`** in `isAgent` (`server/utils/accessPolicy.js:3`). The DB CHECK does not allow it.
- **`'System'`** for the API-key principal.

`authorize()` silently treats **CX and BC Officer as equivalent** (`server/middleware/auth.js:84-95`). CONFIRMED

### 3.2 Permission layers (server)

```mermaid
flowchart TD
  R["Request /api/*"] --> A["authenticate<br/>JWT verify + DB reload"]
  A --> P1["apiRoleAllowed (accessPolicy.js:28-58)<br/>URL policy: Sales Agents + non-MYFI partners"]
  P1 --> P2["isApiRequestDenied (permissionPolicy.js:41-51)<br/>role_permissions.denied_modules"]
  P2 --> P3["authorize(...roles) / requireRoles / protectRoute<br/>per route (where present)"]
  P3 --> P4["recordAccess(resource) (recordAccess.js)<br/>row ownership for partner users & agents"]
  P4 --> P5["tenantQuery (tenantQuery.js)<br/>SQL rewrite → partner-filtered CTEs"]
  P5 --> C["Controller (+ ad hoc checks)"]
```

| Layer | What it does | Evidence |
|---|---|---|
| `apiRoleAllowed` | **Sales Agents:** only call cards, client requirements, their own user/password, settings/access, and GET reference data. **Non-MYFI partner users:** no settings, users, or partner admin. Reference data is GET-only. Dashboards are limited to Sales Admin GET on main, sales, and dispatch. Allowed modules: call cards, client requirements, job orders, dispatch call logs, inventory monitoring. **`/api/clients`:** MYFI Adm/SAd/OMD/Dsp only. Forecast APIs are MYFI only. | `server/utils/accessPolicy.js:28-58` |
| Module deny-lists | 18 modules (`sales, omd, cx, business-center, call-cards, dispatch, clients, inbound, outbound, cx-logs, payments, subscribers, inquiries, outages, ports, ibas, reports, users`) map to page routes and API prefixes. They can only **narrow** access. Admin is protected by a DB CHECK. Own-profile requests are exempt. `PUT` call cards that carry `omd_*` or `cx_*` fields are blocked when the module is denied. | `server/utils/permissionPolicy.js:4-51`; `server/db/ROLE_PERMISSIONS.md` |
| Route roles | `authorize`, `requireRoles` (strict; no CX/BC equivalence), and `protectRoute` (reuses the page map) | `auth.js:78-103`; `routeProtection.js` |
| Row access | Partner users can only touch records of their partner. Agents are forced to `agent = self` and cannot set `sales_*`, `omd_*`, `cx_*`, `workflow_status`, or `current_stage`. Partner reassignment is blocked. | `server/middleware/recordAccess.js:6-79` |
| Tenant SQL rewrite | For partner users, regex-rewrites `users, call_card_tracker, job_orders, clients, dispatch_call_logs, teams, freelance_agents` into CTEs filtered by partner. MYFI and null-partner users are unscoped. | `server/services/tenantQuery.js` |

**Tenant identity is based on a name.** `isMyfi` compares `partner_name.trim().toLowerCase() === 'myfi'` (`accessPolicy.js:4`), and a NULL partner is also treated as organization-wide. Renaming the MYFI partner would change every user's privileges. CONFIRMED / INFERRED impact

### 3.3 Role × module matrix (page baseline from `server/utils/roleRoutes.json`)

Key: ✓ = page allowed. Excluded modules are omitted. Module deny-lists can remove access per role at runtime.

| Module / page | Admin | Sales Agent | Sales Admin | OMD | CX | BC Officer | Dispatch |
|---|---|---|---|---|---|---|---|
| Call Card Tracker (list/create/view) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Call Card edit | ✓ | | ✓ | ✓ | | | |
| OMD Validation | ✓ | | ✓ | ✓ | | | |
| CX Confirmation | ✓ | | ✓ | ✓ | **✗** (API allows) | | |
| Dispatch | ✓ | | ✓ | ✓ | ✓ | ✓ | ✓ |
| Sales Client | ✓ | | ✓ | ✓ | | | ✓ |
| Dashboards: Sales | ✓ | | ✓ | ✓ | ✓ | ✓ | ✓ |
| Dashboards: Business Center | ✓ | | | | ✓ | ✓ | |
| Dashboards: Dispatch Monitoring | ✓ | | ✓ | ✓ | | | ✓ |
| Inbound communication logs | ✓ | | | | ✓ | ✓ | ✓ |
| Outbound / survey / CX logs, Car Crew | ✓ | | | | ✓ | ✓ | |
| Payment logs, IBAS audit trail, daily collections | ✓ | | | | ✓ | ✓ | |
| Inquiries | ✓ | | | | ✓ | ✓ | |
| Outages | ✓ | | ✓ (API 403) | ✓ (API 403) | ✓ | ✓ | |
| NAP Ports | ✓ | | ✓ | ✓ | ✓ | ✓ | ✓ |
| Reports | ✓ | | ✓ | ✓ | ✓ | ✓ | ✓ |
| Settings / Users / Partners | ✓ | | ✓ | ✓ | | | |
| Settings / Roles | ✓ | | | | | | |

Non-MYFI partner users may hold only Sales Admin or Sales Agent (`server/services/partnerService.js`, `validPartnerRole`). Partner Sales Admins see the Main, Sales, and Dispatch dashboards, Users, Call Cards, and Dispatch (`server/README.md`; `Sidebar.tsx:348-400`).

### 3.4 Route protection sweep (backend)

| Route module | Authentication | Per-route role check |
|---|---|---|
| auth | `/login` public; others JWT | — |
| call-card-tracker | JWT + recordAccess | create/update: all roles; delete and manual: Admin |
| client-requirements | JWT + recordAccess | **none** |
| clients | JWT | Adm, SAd, OMD, Dsp (+ MYFI only) |
| customer-experience-logs, inquiries, outbound, audit-trail-collections, payment-logs, outages | JWT | Adm, CX, BC (Admin-only deletes) |
| daily-payment-summaries | JWT | Adm/CX/BC; approve Adm/BC; export Adm; **upload none** |
| dashboard | JWT + protectDispatchServices | **none** |
| dispatch-call-logs | JWT + recordAccess | **none** |
| freelance-agents, teams | JWT | **none** (writes included) |
| inbound-logs | JWT | read: 6 roles; write: Adm, CX, BC, Dsp |
| inventory-monitoring | JWT + protectRoute | page map (Adm, SAd, OMD, Dsp) |
| isp-providers | **GET public**; writes JWT | writes: Admin |
| job-orders | `PUT /:id/description` **API key only**; others JWT + recordAccess | reads: 6 roles; writes: Adm, SAd, OMD |
| locations | JWT | none |
| modem-pull-out | JWT | Adm, CX, BC, Dsp |
| nap-ports | JWT | 6 roles (all except Sales Agent) |
| partners | JWT | writes: Adm, SAd, OMD |
| plan-points | JWT | **none** (PUT included) |
| reports | JWT | 6 roles + per-report allow-list |
| settings | JWT | `/roles*`: Admin |
| sso | `/generate-token` JWT; **`/validate-token` public** | — |
| survey-call-logs | JWT | **none** |
| users | JWT + recordAccess | list/create: Adm, SAd, OMD; other checks in the controller |
| `/uploads` static | **none** | — |

### 3.5 Frontend route gating

| Mechanism | Behaviour | Gaps |
|---|---|---|
| `middleware.ts` (edge) | Verifies the `token` cookie with `jose`. Uses the token's role with `hasRouteAccess` and redirects unauthorized users to their default dashboard. | Treats `/api` as public (`:14`). Has a **hardcoded fallback JWT secret** (`:30`). Its partner gate reads `payload.company`, which tokens never contain, so it is dead code (`:66-85`). The redirect for an authenticated user visiting `/login` is unreachable. |
| `src/components/layout/RouteProtection.tsx` (client) | Calls `GET /api/settings/access` on each navigation. Combines `partnerPageAllowed`, `hasRouteAccess`, and the denied routes. | This is the effective gate for partners and modules, but it runs client-side only |
| `src/app/layout/Sidebar.tsx` | Hardcoded role arrays per menu, plus `isRouteDenied` | A third copy of the access rules. Churn is never shown. The IBAS Audit Trail link ignores the `ibas` deny-list. |
| `src/hooks/useRBAC.ts`, `useAuth.ts` | localStorage-based checks | Use stale role data |

`canAccessDashboard` has three diverging copies: `server/utils/rbac.js:51-86`, `src/lib/rbac.ts:72-108`, and `Sidebar.tsx:152-190`. CONFIRMED

## 4. SSO (CRM → MSP-IVS)

- `POST /api/sso/generate-token` (JWT required) signs a **5-minute HS256 JWT** with `SSO_SECRET` (hardcoded fallback at `server/controllers/ssoController.js:10`).
  - Payload: `userId, username, email, firstName, lastName, position, department, role, timestamp, nonce`. There is no partner and no audience claim.
  - The token is upserted into `sso_tokens`, one row per user.
- `POST /api/sso/validate-token` has **no authentication**. It verifies the JWT, marks the DB row used, and returns the user profile.
  - If the DB row is missing or was superseded by a newer token, **validation still succeeds**, so a token can be replayed within 5 minutes. CONFIRMED
  - Errors include `error.message`.
- **The CRM frontend never calls generate-token.** The "Inventory System" sidebar item is a plain link with an `http://` fallback URL. CONFIRMED
- **Unknown:** whether MSP-IVS calls validate-token or verifies the JWT itself, and how IVS matches users.

## 5. API key (Inventory → CRM)

- Header `X-API-Key` is compared to `EXTERNAL_API_KEY` with `!==` (not constant-time). The server returns 500 if the key is unset. CONFIRMED
- The key is used on one route only: `PUT /api/job-orders/:id/description`. It is registered before `authenticate`, so it bypasses partner scoping and module permissions.
- There is one static key with no per-client identity and no rotation.
- `ipWhitelist` helpers exist in `apiKeyAuth.js:72-91` and `security.js:241-267` but are **unused**.

## 6. Other security controls

| Control | Defined | Applied | Evidence |
|---|---|---|---|
| CSRF middleware | Yes | **No** (only the token-issuing endpoint is mounted) | `server/middleware/security.js:20-56`; `server.js:98` |
| Security headers / helmet | Yes | Yes (CSP disabled in helmet; a custom CSP on API responses) | `server.js:59-66` |
| Next.js security headers | — | **None** | `next.config.mjs` |
| CORS | Yes | Allowed origins: `FRONTEND_URL`, localhost, `crm.myfi.com.ph`, a regex `^https://.*\.myfi\.com\.ph$` (commented "Temporary… debugging"), and **http** private-LAN origins on :3000. `credentials: true`. | `server.js:69-86` |
| Rate limiting | 6 in-memory limiters | Only password change | `server/middleware/rateLimiter.js`; `userRoutes.js:42` |
| Input sanitization | `sanitization.js` | Only in user and call-card routes | grep |
| Validation middleware | `validation.js` | 9 route modules | grep |
| Security logger | Yes | Yes. It logs the full request body on a "suspicious" match, which may include passwords. | `security.js:197-205` |
| `trust proxy` | — | Not set, so IP-based logic sees the proxy's IP | `server.js` |

## 7. Security risks (source-evidenced)

| # | Severity | Risk | Evidence | Label |
|---|---|---|---|---|
| S1 | High | Initial password equals the username, returned in plaintext, with no forced change | `userController.js:206-266` | CONFIRMED |
| S2 | High | No login rate limiting or account lockout | `authRoutes.js:4,10` | CONFIRMED |
| S3 | High | Password can be changed via `PUT /api/users/:id` without the current password, a policy check, or a rate limit | `userController.js:365-398` | CONFIRMED |
| S4 | High | `/uploads` (KYC and finance documents) is served without authentication | `server.js:94-95` | CONFIRMED |
| S5 | High | Path traversal in `DELETE /api/client-requirements/upload/:filename` | `clientRequirementsController.js:345-357` | INFERRED |
| S6 | Med-High | Hardcoded fallback secrets: JWT in Next middleware, SSO, and the DB password | `middleware.ts:30`; `ssoController.js:10`; `database.js:15` | CONFIRMED |
| S7 | Medium | Unauthenticated SSO validation endpoint with a replay gap | `sso.js:16`; `ssoController.js:146-177` | CONFIRMED |
| S8 | Medium | Tokens are kept in localStorage and a non-HttpOnly cookie (exposed to XSS), with no revocation | `login/page.tsx:99-112` | CONFIRMED |
| S9 | Medium | Write endpoints with no role check: teams, freelance agents, plan points, dispatch call logs, survey logs, client requirements, payment-summary upload | [§3.4](#34-route-protection-sweep-backend) | CONFIRMED |
| S10 | Medium | Actor fields are taken from the request body (`user_id`, `collector_name`), so they can be spoofed | `inboundLogsController.js`; `paymentLogsController.js:159-163`; `modemPullOutController.js` | CONFIRMED |
| S11 | Medium | Broad CORS (any `*.myfi.com.ph` subdomain, plus http LAN origins) with credentials | `server.js:72-84` | CONFIRMED |
| S12 | Medium | Unauthenticated `GET /api/isp-providers` and the `/api/geocode` proxy | `ispProviderRoutes.js:13`; `middleware.ts:14` | CONFIRMED |
| S13 | Medium | No UNIQUE constraint on `users.email` or `users.username` | `msp_crm_schema.sql` | CONFIRMED (dump) |
| S14 | Low-Med | Tenant privilege is keyed on the partner **name** "MYFI", and a NULL partner means organization-wide | `accessPolicy.js:4,9` | CONFIRMED |
| S15 | Low | `error.message` is returned to clients in many controllers | various | CONFIRMED |
| S16 | Low | Regex-based SQL rewriting for tenancy is brittle | `tenantQuery.js` | INFERRED |

## 8. Test coverage of authorization

The tests cover partner and agent scoping well (`accessPolicy`, `permissionPolicy`, `recordAccess`, `partnerService`, `dispatchResponseScope`, `activationOverviewScope`, `callCardPartnerFilter`, `inventoryMonitoringRoutes`, `settingsRoutes`, `partnersRoutes`, `userPartnerRoles`, `agentAuthentication`).

**Not tested:** login, password change and self-update, SSO, the API key, rate limiting, CORS, Next `middleware.ts`, and `RouteProtection`. CONFIRMED

[← Back to README](README.md)
