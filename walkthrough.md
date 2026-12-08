# Audit Aplikasi & Verifikasi Keamanan — PINTU v3.0

# Security Summary

**Reviewed Files:** `api/gas.ts`, `api/gas-bundle.ts`, `api/gas/test.ts`, `api/push-cron.ts`, `server.ts`, `server/engine.ts`, `server/pushService.ts`, `gas-backend/02_DatabaseRepo.gs`, `gas-backend/03_AuthService.gs`, `gas-backend/04_ConflictAndBusiness.gs`, `gas-backend/05_WorkflowAndAudit.gs`, `gas-backend/06_Code.gs`, `src/context/PintuContext.tsx`, `src/components/AgendaDetailModal.tsx`, `src/components/CommonUI.tsx`, `src/components/AppShell.tsx`, `src/components/AuthModals.tsx`, `src/components/MobileDashboardView.tsx`, `src/utils/formatters.ts`, `src/views/DashboardView.tsx`, `src/views/PeminjamanView.tsx`, `src/views/PengaturanView.tsx`, `src/views/KalenderView.tsx`, `src/views/BelanjaView.tsx`, `.env.example`, `vite.config.ts`.

**Issues Resolved:** 3 issues fixed across the GAS backend, sandbox engine, and Vercel endpoint proxy (plus UI/UX contrast, WebP image optimization, and user list pagination improvements).

### Issues Resolved

| Category | Location | Resolution |
| --- | --- | --- |
| Fail-Open Internal Push Endpoints | `gas-backend/06_Code.gs` (`deactivatePushEndpointsInternal`, `collectAgendaPushReminders`) | Enforced fail-closed verification requiring a configured and matching `API_SECRET` or `PUSH_CRON_SECRET` on all external `doPost` requests; unauthenticated requests are rejected even when Script Properties are not yet configured. Internal time-driven triggers continue calling `collectPendingAgendaReminders_()` directly without going through `doPost`. |
| Unbounded Agenda Link Schemes | `server/engine.ts` (`saveAgenda`) & `gas-backend/04_ConflictAndBusiness.gs` (`saveAgendaWithValidation_`) | Added `sanitizeOptionalHttpUrl` / `sanitizeOptionalHttpUrl_` validation on both create and update paths to restrict `linkMeeting` and `linkBahan` strictly to `http://` and `https://` URLs, rejecting `javascript:` and `data:` payloads before persistence. |
| Missing Outbound Fetch Timeout | `api/gas/test.ts` | Added `AbortSignal.timeout(15000)` to outbound Apps Script ping requests, matching `server.ts` so stalled remote responses cannot hang serverless invocations. |

### Safeguards Verified

| Safeguard | Mechanism | Scope |
| --- | --- | --- |
| Secrets & Environment Hygiene | `.env.example` contains placeholders only; VAPID private key, `SESSION_SECRET`, `GAS_API_SECRET`, and `PUSH_CRON_SECRET` are read exclusively from server environment variables or Apps Script Properties and never exposed to client bundles. | Backend proxies & client build |
| Role-Based Access Control (RBAC) | Signed HMAC-SHA256 session tokens (`server/engine.ts`, `gas-backend/03_AuthService.gs`), self-registration forced to least-privilege `['Pegawai']` + `'Menunggu Persetujuan'`, guest `bootstrapCore` strips user accounts/emails, and `getPrivateFile` enforces staff/approver roles or explicit owner match. | All API routes & GAS actions |
| SSRF & Formula Injection Defense | `isValidGasWebAppUrl` restricts GAS proxy targets strictly to `https://script.google.com/macros/s/...` without embedded credentials; `isValidPushEndpointUrl` requires HTTPS push endpoints; `downloadCsv` in `src/utils/formatters.ts` neutralizes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`). | Proxy routes & CSV exports |
| Dependency Advisories Check | Executed `bun audit`: `glob@11.1.0` & `minimatch` (build-time `vite-plugin-pwa > workbox-build`) and `xlsx@0.18.5` (client-side authenticated admin/SDM spreadsheet parser; latest available npm version is `0.18.5`). No server-side or anonymous exposure of `xlsx`. | `package.json` / `bun.lock` |

## PoC Verification

Each vulnerability fix and core negative path was exercised through automated runtime verification against `PintuEngine` (with `.pintu-store.json` snapshot backup/restore) and direct validation against the patched GAS ES5 logic:

1. **Unauthenticated & Cross-Role Rejection (`Pegawai` vs `Admin`):**
   - Verified `dispatch('saveAgenda', ..., null)` throws an authentication error.
   - Verified `register` with client-supplied `roles: ['Admin'], statusAkun: 'Aktif'` ignores client claims and assigns `roles: ['Pegawai']` and `statusAkun: 'Menunggu Persetujuan'`.
   - Verified an active `Pegawai` session calling `saveAgenda`, `updateConfig`, or `getPrivateFile` on another record fails with an authorization error.
2. **Agenda Link & SSRF URL Rejection:**
   - Submitted `saveAgenda` with `linkMeeting: 'javascript:alert(1)'`; confirmed backend validation throws `Tautan Meeting harus diawali https:// atau http://.` before saving.
   - Tested `sanitizeOptionalHttpUrl_` extracted from `gas-backend/04_ConflictAndBusiness.gs` against `javascript:alert(1)` and `data:text/html,...`; confirmed both throw before writing to Google Sheets, while valid `https://zoom.us/j/123` succeeds.
   - Submitted `updateConfig` with `gasWebAppUrl: 'http://169.254.169.254/latest'`; confirmed rejection.
3. **Fail-Closed GAS Internal Push Endpoints:**
   - Inspected and verified `gas-backend/06_Code.gs` lines 107–131: removed the conditional `&& ids.API_SECRET` and `storedCronSec &&` skip guards so both `deactivatePushEndpointsInternal` and `collectAgendaPushReminders` always reject external `doPost` requests unless `hasServerTrust` / `hasCronTrust` is explicitly `true`.
4. **Business Conflict & Negative Path Checks:**
   - Verified `saveAgenda` rejects inverted time ranges (`jamSelesai <= jamMulai`) and overlapping leader/room slots (`Bentrok...`).
   - Verified `createLoan` rejects overlapping vehicle schedules on the same date/time window.

## Additional Audit Fixes Applied

- **UI/UX (WCAG 2.1 AA Contrast):** Upgraded readable light-mode secondary labels using `text-slate-400` on white/`#F3F5F9` backgrounds to `text-slate-600 dark:text-slate-400` in `DashboardView.tsx`, `AppShell.tsx`, `PeminjamanView.tsx`, `KalenderView.tsx`, `BelanjaView.tsx`, and `PengaturanView.tsx`.
- **Performa (WebP, Lazy Loading & Paginasi):** Converted UI showcase/logo raster images to optimized WebP (`public/assets/emblem-pintu.webp` at `5.6 KB` vs `93 KB` PNG; `public/assets/kanwil-lampung.webp` at `157 KB` vs `348 KB` JPG), added `loading="lazy"` and `decoding="async"` on offscreen/modal/card images plus `webp` precaching in `vite.config.ts`, and added 10-row `PaginationControls` to the user management table in `PengaturanView.tsx`.
