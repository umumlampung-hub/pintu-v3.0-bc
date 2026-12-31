# Security Summary

**Reviewed Files:** 34 (`api/gas.ts`, `api/gas-bundle.ts`, `api/gas/test.ts`, `api/push-cron.ts`, `server.ts`, `server/engine.ts`, `server/pushService.ts`, `gas-backend/02_DatabaseRepo.gs`, `gas-backend/03_AuthService.gs`, `gas-backend/04_ConflictAndBusiness.gs`, `gas-backend/05_WorkflowAndAudit.gs`, `gas-backend/06_Code.gs`, `src/App.tsx`, `src/context/PintuContext.tsx`, `src/components/AppShell.tsx`, `src/components/AuthModals.tsx`, `src/components/AvatarCropModal.tsx`, `src/components/CommonUI.tsx`, `src/components/MonthlyRealisasiSummary.tsx`, `src/components/PdfReportViewerModal.tsx`, `src/components/PengumumanCard.tsx`, `src/components/UserAvatar.tsx`, `src/utils/formatters.ts`, `src/utils/pdfSource.ts`, `src/views/BelanjaView.tsx`, `src/views/DashboardView.tsx`, `src/views/HelpdeskSarprasView.tsx`, `src/views/KalenderView.tsx`, `src/views/ManajemenKinerjaView.tsx`, `src/views/PeminjamanView.tsx`, `src/views/PengaturanView.tsx`, `src/views/RuangPimpinanView.tsx`, `src/views/RumahDinasView.tsx`, `.env.example`)
**Issues Resolved:** 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Fail-Open Internal Push Endpoints | `gas-backend/06_Code.gs` | 107 | `deactivatePushEndpointsInternal` and `collectAgendaPushReminders` bypassed secret checks when Script Properties were unset. | High | Fixed | Enforced fail-closed verification requiring configured, matching secrets on external `doPost` calls while keeping time-driven triggers internal. |
| Unbounded Agenda Link Schemes | `server/engine.ts` / `gas-backend/04_ConflictAndBusiness.gs` | 1599 | `linkMeeting` and `linkBahan` accepted arbitrary URL schemes such as `javascript:` or `data:`. | High | Fixed | Added `sanitizeOptionalHttpUrl` / `sanitizeOptionalHttpUrl_` validation on create and update flows to allow only `http://` and `https://`. |
| Missing Outbound Fetch Timeout | `api/gas/test.ts` | 30 | Outbound Apps Script ping requests had no timeout limit. | Medium | Fixed | Added `AbortSignal.timeout(15000)` to match the Express gateway and prevent stalled serverless requests. |
| SVG & Protocol-Relative Image Payloads | `server/engine.ts`, `gas-backend/06_Code.gs`, `gas-backend/03_AuthService.gs`, `src/views/ManajemenKinerjaView.tsx` | 2717, 4830, 5009 | Helpdesk attachments (`fotoDataUrl`), report covers (`coverUrl`), and profile avatars (`avatarUrl`) could accept SVG `data:image/svg+xml` data URIs or protocol-relative `//` URLs. | High | Fixed | Enforced strict raster MIME regex (`image/jpeg`, `jpg`, `png`, `webp`, `gif`) with size limits and rejected protocol-relative `//` URLs across Node engine, GAS backend, and client form validation. |
| Fallback GAS Role Alignment | `server.ts`, `api/gas.ts` | 489 | Fallback `updateConfig` role guard checked `'Pelaksana SDM'` without `'Pelaksana SDM dan Kinerja'`, risking false 403 rejections against legacy GAS deployments. | Medium | Fixed | Updated fallback authorization check and 403 error message to accept both `'Pelaksana SDM dan Kinerja'` and `'Pelaksana SDM'` alongside `'Admin'`. |
| Redirect-Based SSRF in Metadata Fetch | `server/mediaNlp.ts` | 145 | `fetchSafeArticleMetadata` used `redirect: 'follow'` after checking only the initial hostname, allowing HTTP 3xx redirects to target private/loopback addresses. | High | Fixed | Replaced with a bounded `redirect: 'manual'` loop (max 3 hops) that re-validates every `Location` target via `sanitizeMediaHttpUrl` and `isBlockedHost`. |
| Unvalidated Dynamic Anchor `href` Attributes | `src/components/PortalAplikasiCard.tsx`, `src/views/PengaturanView.tsx`, `src/views/ManajemenKinerjaView.tsx`, `src/utils/pdfSource.ts` | 164, 322, 5135, 1083, 132 | Dynamic external URLs were bound directly to `href` (and `parsePdfReportUrl`'s catch fallback returned raw input), leaving a defense-in-depth gap against `javascript:`/`data:` schemes. | Medium | Fixed | Wrapped dynamic anchor bindings with `safeExternalUrl(...)` and restricted `parsePdfReportUrl` strictly to `http:`/`https:` (plus `data:application/pdf`/`blob:`), returning empty URLs on invalid/unsafe input. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Environment Hygiene | `.env.example`, `server.ts`, `api/gas.ts` | Private secrets (`SESSION_SECRET`, `GAS_API_SECRET`, `PUSH_CRON_SECRET`, `VAPID_PRIVATE_KEY`) are loaded solely from server environment variables or GAS Script Properties and never bundled into client assets. |
| Role-Based Access Control (RBAC) | `server/engine.ts`, `gas-backend/03_AuthService.gs`, `gas-backend/06_Code.gs` | HMAC-SHA256 signed tokens validate identity server-side; self-registration coerces accounts to `['Pegawai']` and `'Menunggu Persetujuan'`; guest `bootstrapCore` strips `users`, internal logs, and `kinerjaLinks`. |
| SSRF & Formula Injection Defense | `server/engine.ts`, `server.ts`, `src/utils/formatters.ts` | `isValidGasWebAppUrl` restricts GAS targets strictly to `https://script.google.com/macros/s/...`; `isValidPushEndpointUrl` requires HTTPS push endpoints; `downloadCsv` neutralizes spreadsheet formula prefixes. |
| Dependency Audit Scope | `package.json`, `bun.lock` | Executed `bun audit`: build-time `glob@11.1.0`/`minimatch` (`vite-plugin-pwa > workbox-build`) and client-side `xlsx@0.18.5` (latest upstream npm release, scoped strictly to authenticated Admin/SDM/Keuangan spreadsheet tools with no anonymous or server-side exposure). |

## PoC Verification

### Unauthenticated, Privilege Escalation & RBAC Enforcement
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication / Role Escalation / Authorization Bypass |
| Impact | High |
| Affected File | `server/engine.ts:1022-1433`, `server.ts:489`, `api/gas.ts` |
| Test Scenario | Unauthenticated `saveAgenda`/`updateConfig`, self-registration with `roles: ['Admin']`, and `Pegawai` role attempting `updateConfig` and `savePegawaiBatch` |

#### How It Was Fixed
Session verification runs before action dispatch (`requireRoles`), self-registration hardcodes `['Pegawai']` + `'Menunggu Persetujuan'`, and fallback proxies recognize `'Pelaksana SDM dan Kinerja'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `saveAgenda` / `updateConfig` enters `dispatch` | Rejected with `Silakan login terlebih dahulu...` |
| 2 | `register` called with `{ roles: ['Admin'] }` | Client role ignored; user saved with `['Pegawai']` and `Menunggu Persetujuan` |
| 3 | `Pegawai` session calls `updateConfig` (`kinerjaLinks`) or `savePegawaiBatch` | Blocked at `requireRoles` with `Akses ditolak: peran Anda tidak memiliki kewenangan untuk aksi ini.` |
| 4 | `Pelaksana SDM dan Kinerja` session updates `kinerjaLinks` and imports `Pegawai` batch | **Authorized & Saved** |

#### Conclusion
**Fix Verified** - Privileged configuration, Kinerja curation, and employee data actions are accessible only to authorized roles.

### XSS, SVG Data URI & Protocol-Relative URL Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe URL Schemes, SVG Script Injection & Protocol-Relative URLs |
| Impact | High |
| Affected File | `server/engine.ts:2717, 4830, 5009`, `gas-backend/06_Code.gs`, `gas-backend/03_AuthService.gs` |
| Test Scenario | `javascript:alert(1)` in `kinerjaLinks.url`; `data:image/svg+xml;base64,...` and `//evil.com/x.png` in `coverUrl`, `fotoDataUrl`, and `avatarUrl` |

#### How It Was Fixed
Strict URL scheme parsers and raster-only `data:image/(jpeg|jpg|png|webp|gif);base64,` regex checks validate all uploaded media and external URLs before persistence.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `updateConfig` receives `url: "javascript:alert(1)"` in `kinerjaLinks` | Rejected with explicit HTTPS/HTTP scheme error |
| 2 | `updateConfig` receives `svg+xml` data URI and `//evil.com/x.png` in `coverUrl` | Both stripped (`coverUrl` set to `undefined`) |
| 3 | `createHelpdeskSarpras` & `updateProfile` receive `svg+xml` data URI or `//evil.com/...` | Rejected with explicit Indonesian image/URL format error |
| 4 | Valid `https://onedrive.live.com/...` URL and `data:image/webp;base64,...` cover/photo | **Accepted & Persisted** |

#### Conclusion
**Fix Verified** - Executable URL schemes, inline SVG payloads, and protocol-relative image URLs cannot be stored or rendered.

### SSRF Guard & Business Conflict Validation
#### Summary
| Field | Value |
|---|---|
| Issue Type | SSRF Target Validation & Schedule Conflict Integrity |
| Impact | Medium |
| Affected File | `server/engine.ts:86-101, 1557-1597`, `api/gas/test.ts:30` |
| Test Scenario | `http://127.0.0.1:3000/macros/s/abc/exec`, `https://evil.com/...`, wrong login password, and overlapping leader/room agenda times |

#### How It Was Fixed
`isValidGasWebAppUrl` restricts GAS endpoints to `https://script.google.com/macros/s/...` without credentials, outbound tests enforce a 15-second timeout, and schedule handlers validate overlapping dates/times.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Private/loopback or non-GAS domains passed to `isValidGasWebAppUrl` | Rejected (`false`); only `https://script.google.com/macros/s/...` passes |
| 2 | Wrong password submitted to `login` and overlapping agenda submitted to `saveAgenda` | Rejected with `Username atau kata sandi tidak valid.` and `Bentrok jadwal pimpinan...` |

#### Conclusion
**Fix Verified** - Private network SSRF targets, invalid credentials, and conflicting schedules are rejected with clear error messages.

### Redirect-Based SSRF & Dynamic Link Scheme Hardening
#### Summary
| Field | Value |
|---|---|
| Issue Type | Redirect-Based SSRF / Unvalidated Dynamic `href` Schemes |
| Impact | High |
| Affected File | `server/mediaNlp.ts:137-177`, `src/utils/pdfSource.ts:62-154`, `src/components/PortalAplikasiCard.tsx:164,322`, `src/views/PengaturanView.tsx:5135`, `src/views/ManajemenKinerjaView.tsx:1083,1385,1507,1738,1800` |
| Test Scenario | `302 Location: http://169.254.169.254/latest/meta-data/` on metadata fetch; `javascript:alert(1)` and `data:text/html,...` passed to `safeExternalUrl` and `parsePdfReportUrl` |

#### How It Was Fixed
Metadata fetches now use `redirect: 'manual'` (max 3 hops) and re-check every redirect target against `http:`/`https:` and the internal IP/hostname blocklist. All dynamic external link anchors now run through `safeExternalUrl`, and `parsePdfReportUrl` rejects non-HTTP(S) schemes instead of echoing raw input.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Redirect target `http://169.254.169.254/...` arrives in `Location` header | Intercepted by `redirect: 'manual'` loop |
| 2 | `isBlockedHost(nextParsed.hostname)` executes in `server/mediaNlp.ts` | Returns `true`; fetch aborts immediately with `{}` |
| 3 | `javascript:alert(1)` and `data:text/html,...` passed to `safeExternalUrl` / `parsePdfReportUrl` | Rejected (`undefined` / empty URL fields) |
| 4 | Valid `https://djpb.kemenkeu.go.id` and Drive/PDF URLs tested | **Accepted & Rendered Safely** |

#### Conclusion
**Fix Verified** - Neither HTTP redirects to internal addresses nor unsafe link schemes can bypass validation.

## Additional Release-Readiness Improvements

- **UI/UX (4 Feedback States & WCAG 2.1 AA Contrast):** Added explicit `syncError` retry banner (`Muat Ulang Data`) in `PintuContext.tsx` / `AppShell.tsx`, `MenuLoadingFallback` in `ManajemenKinerjaView.tsx`, Empty state + `PaginationControls` in `RuangPimpinanView.tsx`, and upgraded remaining `text-slate-400` / `dark:text-slate-500` readable labels across `AuthModals.tsx`, `MonthlyRealisasiSummary.tsx`, `BelanjaView.tsx`, `PeminjamanView.tsx`, `PengaturanView.tsx`, `PengumumanCard.tsx`, and `ManajemenKinerjaView.tsx`.
- **Performa (WebP Compression, Lazy Loading & Paginasi):** Converted client cover/PDF thumbnail/avatar/Helpdesk uploads to `image/webp` (`src/utils/pdfSource.ts`, `src/components/AvatarCropModal.tsx`, `src/views/HelpdeskSarprasView.tsx`), added `loading="lazy"` and `decoding="async"` on `UserAvatar.tsx`, `PdfReportViewerModal.tsx`, `PeminjamanView.tsx`, `RumahDinasView.tsx`, and `HelpdeskSarprasView.tsx`, and added 10-item `PaginationControls` to `RuangPimpinanView.tsx`, `PengumumanCard.tsx` archive, and `ManajemenKinerjaView.tsx`.
- **Database Architecture Accuracy:** Persistence runs on Google Spreadsheets (`gas-backend/02_DatabaseRepo.gs` with batch reads + `ScriptCache` + execution cache) and local JSON snapshot storage (`.pintu-store.json`) with in-memory `Map` lookups (`unitMap`, `userNameMap`), rather than an SQL relational database engine.
