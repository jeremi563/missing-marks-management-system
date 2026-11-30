# API Contract and Conventions

## 1. Purpose and status

This document records the REST API conventions and the currently implemented role-based routes. Routes and workflow details are described in their module sections below; open decisions are identified where they still apply.

The shared Express application implements the health endpoint and authentication contract below. The role-module routes listed in this document are implemented; individual sections describe their request, response and authorization behavior.

## 2. Base path

All backend endpoints should be versioned under:

```text
/api/v1
```

Role-based route prefixes:

```text
/api/v1/auth
/api/v1/student
/api/v1/lecturer
/api/v1/cod
/api/v1/admin
```

## 3. HTTP conventions

Use HTTP methods consistently:

- `GET` — retrieve a resource or list.
- `POST` — create a resource or trigger a defined action.
- `PATCH` — partially update a resource.
- `PUT` — replace a resource only where full replacement is intended.
- `DELETE` — delete only where deletion is allowed by the agreed retention policy.

Use plural resource names for collections, for example `/reports`. Use `:id` for a resource identifier.

## 4. Initial route catalogue

### Authentication

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/auth/register` | Begin a lecturer account request. Students are provisioned from the administrator's roster on first sign-in. |
| GET | `/api/v1/auth/departments` | List admin-created departments for lecturer registration. |
| GET | `/api/v1/auth/csrf` | Issue a signed CSRF token for browser requests. |
| POST | `/api/v1/auth/register-department` | Match lecturer identity details to the pending account and submit it to a department COD. |
| POST | `/api/v1/auth/login` | Authenticate with a role-specific identifier, password, and selected account type. |
| POST | `/api/v1/auth/session/extend` | Extend the authenticated session before its JWT expires. |
| POST | `/api/v1/auth/verify-email` | Verify an email using a single-use token. |
| POST | `/api/v1/auth/resend-verification` | Request another email-verification message. |
| POST | `/api/v1/auth/forgot-password` | Request a password-reset message. |
| POST | `/api/v1/auth/reset-password` | Set a new password with a single-use token. |
| POST | `/api/v1/auth/change-password` | Change the authenticated user's password. |
| POST | `/api/v1/auth/change-email` | Change the authenticated user's email after confirming their current password. |
| POST | `/api/v1/auth/logout` | End the authenticated session/token where supported. |
| GET | `/api/v1/auth/me` | Return the authenticated user's permitted profile summary. |

### Registration and authentication

- Newly chosen passwords must be 8–128 characters and include at least one letter, one number, and one non-whitespace special character. This applies to registration, password reset/change, and administrator-created or updated passwords. Roster students' generated registration-number temporary password is exempt; their first-login replacement must meet this policy.
- Registration-number examples use placeholders: `AB` means any two letters, `01243` means any five digits, and `year` means a four-digit year; these are not fixed literal values.
- `POST /api/v1/auth/register` accepts `{ "displayName": "...", "registrationNumber": "AB/0123/staffnumber", "email": "...", "password": "..." }` for lecturer registration only. Student self-registration is disabled. The administrator imports student registration-number/email pairs into the roster. A student signs in using their roster registration number as both the identifier and temporary password; on the first successful sign-in, the system creates and links their student account and requires them to choose a private password before accessing any other feature. Student login is available only when the roster entry maps to an existing department and course. Public registration cannot request student, COD, or administrator access.
- Lecturer registration is a two-step process. After the shared registration form, the lecturer re-enters their name, email, staff number, and password in the department form, selects one or more departments, and marks one selected department as primary. `GET /api/v1/auth/departments` returns departments available for registration; `POST /api/v1/auth/register-department` accepts those repeated identity fields plus `departmentIds` and `primaryDepartmentId`, and verifies they match the original pending account before assigning the primary department. No duplicate account is created. The primary department's designated COD approves or rejects the lecturer account. Requests for additional departments are created during this step, but their CODs can decide them only after the primary COD approves the account. Lecturer/COD sign-in does not require email verification.
- Administrators create departments in Academic setup and assign each a unique two-uppercase-letter student-number prefix, such as `IN` for Computing. The Students page groups accounts by an exact, case-sensitive prefix match. CODs are promoted from active, approved lecturers on the Lecturers page; each department has one `designatedCodUserId`, and a lecturer can be designated in multiple departments. An administrator can still review department-registered applications, while `GET /api/v1/cod/pending-lecturer-approvals` and `PATCH /api/v1/cod/lecturer-approvals/:id` let a COD review only applicants belonging to their designated department. COD approval decisions cannot assign the COD role; administrators manage COD roles separately. Administrator numbers follow `admin/DD/YYYY` (for example, `admin/12/2026`), where `DD` is any two digits and `YYYY` is a four-digit year no later than the current year. They can only be created by an administrator or through the initial administrator bootstrap.
- `POST /api/v1/auth/login` accepts `{ "identifier": "...", "password": "...", "accountType": "student" }`, where `accountType` may be `student` or `staff`; `identifier` must be the user's assigned registration number (student, staff, or administrator), and email login is not supported. The selected account type must match the authenticated user's roles: `student` requires the student role, while `staff` requires lecturer, COD, or administrator access. For a roster student without a linked account, the password must match the registration number; the account is provisioned on successful first sign-in and the response identifies that the temporary password must be changed. Student requests other than `GET /api/v1/auth/me`, `POST /api/v1/auth/change-password`, and logout are blocked until the temporary password is replaced. Student numbers, staff numbers and administrator numbers are globally unique and normalized to uppercase. A lecturer/COD account may hold both staff roles and uses one staff number. Existing accounts must have an entry in `account_login_identifiers` to sign in by number; migration backfills identifiers from student and lecturer profiles and assigns a generated `ADMIN-<user-id>` identifier to existing administrators that had no administrator number.
- Login sets a 15-minute JWT in the `access_token` HttpOnly, SameSite=Strict cookie and returns its expiry timestamp. The cookie is Secure in production. The frontend warns the user two minutes before expiry.
- Browser clients must send a signed token in `X-CSRF-Token` for state-changing requests. Obtain one from `GET /api/v1/auth/csrf`; the frontend API client does this automatically. Cookie-authenticated external clients must obtain and send the token themselves. Bearer-only clients do not need a CSRF token.
- Authenticated `POST /api/v1/auth/session/extend` replaces the current JWT and cookie with a new 15-minute session and returns the new expiry timestamp. The current JWT must still be valid; expired sessions must sign in again.
- `POST /api/v1/auth/verify-email` accepts `{ "token": "..." }`. Verification tokens are single-use, expire after 24 hours, and are stored only as hashes.
- `POST /api/v1/auth/resend-verification` accepts `{ "email": "..." }`; the response does not disclose whether an account exists.
- `POST /api/v1/auth/forgot-password` accepts `{ "email": "..." }`; its response does not disclose whether an account exists. `POST /api/v1/auth/reset-password` accepts `{ "token": "...", "password": "..." }`. Reset tokens are single-use and expire after one hour.
- Authenticated `POST /api/v1/auth/change-password` accepts `{ "currentPassword": "...", "newPassword": "..." }`; it verifies the current password and requires the new password to meet the password policy above.
- Authenticated `POST /api/v1/auth/change-email` accepts `{ "email": "...", "currentPassword": "..." }`; it verifies the current password and sends a single-use verification link to the new address. The existing email remains authoritative until the link is used. Delivery failure invalidates the undelivered token, and the response indicates whether the email was sent.
- Authenticated `POST /api/v1/auth/change-email` accepts `{ "email": "...", "currentPassword": "..." }`; it verifies the current password and sends a single-use verification link to the new address. The existing email remains authoritative until the link is used. Delivery failure invalidates the undelivered token, and the response indicates whether the email was sent.
- `POST /api/v1/auth/logout` clears the cookie. This is stateless logout; an already copied token remains valid until expiry.
- `GET /api/v1/auth/me` returns the authenticated user's ID, email, display name, database roles, and current session expiry timestamp.
- Protected middleware also accepts a Bearer token for non-browser clients. Roles are reloaded from PostgreSQL on each protected request, so role changes take effect immediately.
- Passwords are stored as bcrypt hashes. Set `JWT_SECRET` to a random secret of at least 32 characters. Never put the secret in source control.
- SMTP delivery is configured with `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, optional `SMTP_USER`/`SMTP_PASSWORD`, `SMTP_FROM`, and `APP_BASE_URL`. Verification/reset links lead to the frontend, which must submit the token to the corresponding API endpoint.
- Auth endpoints have per-IP in-memory rate limits. Deployments with multiple API instances should configure a shared rate-limit store.
- Existing approved accounts are backfilled as verified to preserve access. Existing student/lecturer profile identifiers are backfilled for identifier login; legacy COD accounts without a staff number can continue using email until an administrator assigns one.

### Student

All routes below are mounted under `/api/v1`. Each requires a valid authenticated user with the `student` role. Ownership is derived from that user; clients must not send a student profile ID. Report and notification lookups are scoped to the authenticated owner, and records outside that scope return `404`.

| Method | Path | Request | Success |
|---|---|---|---|
| GET | `/api/v1/student/profile` | No body. | `200`, own profile. |
| GET | `/api/v1/student/marks` | Optional UUID `academicPeriodId`; no student ID is accepted. | `200`, official marks for the authenticated student's profile, with assessment, course-unit, and period details. |
| GET | `/api/v1/student/reports` | Optional `page` and `limit`. | `200`, own reports and pagination. |
| POST | `/api/v1/student/reports` | JSON fields `courseUnitId`, `academicYear`, `description`; optional `assessmentId`, `assessmentComponent`. To attach files, send multipart fields with the same names and repeat `evidence` for each file. | `201`, submitted report; automatically assigned to and notifies the lecturer mapped to the unit/year when one exists. |
| GET | `/api/v1/student/reports/:reportId` | UUID `reportId`; no body. | `200`, own report with status timeline. |
| GET | `/api/v1/student/reports/:reportId/comments` | UUID `reportId`; no body. | `200`, comments visible to the student. |
| POST | `/api/v1/student/reports/:reportId/comments` | UUID `reportId`; `{ "body": "..." }`. | `201`, clarification comment. |
| PATCH | `/api/v1/student/reports/:reportId` | UUID `reportId`; at least one of `assessmentId`, `assessmentComponent`, `description`. | `200`, updated report. |
| POST | `/api/v1/student/reports/:reportId/withdraw` | UUID `reportId`; no body. | `200`, report with `Withdrawn` status. |
| POST | `/api/v1/student/reports/:reportId/appeals` | UUID `reportId`; JSON `{ "reason": "...", "comments": "..." }` or multipart fields plus repeated `evidence` file parts. `comments` is optional. | `201`, submitted appeal and safe evidence metadata when attached. |
| GET | `/api/v1/student/attendance` | Optional `page` and `limit`. | `200`, own attendance history and pagination. |
| POST | `/api/v1/student/attendance/check-in` | `{ "token": "64-character rotating QR challenge", "latitude": -1.28, "longitude": 36.81, "accuracyMeters": 12, "capturedAt": "ISO datetime with timezone offset" }`. Accuracy and capture time are mandatory. | `201`, successful attendance record and session summary; the server rejects missing/stale/poor GPS readings and points outside the classroom radius. The challenge must be current and unexpired. Attendance is `PRESENT` through the session's configured grace cutoff (default 10 minutes after start) and `LATE` afterward; CAT and EXAM workflows remain unchanged. |
| GET | `/api/v1/student/cat-submissions` | Optional `page`, `limit` (maximum 100), and status (`PENDING_REVIEW`, `VERIFIED`, `REJECTED`, `LEGACY_REVIEWED`, or `LEGACY_UNVERIFIED`). No student ID is accepted. | `200`, own CAT submissions with assessment, course unit, academic year/period, status, and rejection reason when applicable. |
| GET | `/api/v1/student/exam-attendance` | Optional `page`, `limit` (maximum 100), and status (`PENDING_REVIEW`, `VERIFIED`, `REJECTED`, or `LEGACY_UNVERIFIED`). No student ID is accepted. | `200`, own EXAM attendance with attendance status (`PRESENT`, `LATE`, or `ABSENT`), verification status, assessment, course unit, academic year, decision timestamp, comments, and rejection reason when applicable. |
| GET | `/api/v1/student/exam-booklets` | No body. | `200`, only the authenticated student's booklet allocations and status; raw QR tokens are never returned by this read endpoint. |
| POST | `/api/v1/student/exam-booklets/scan` | `{ "sessionId": "UUID", "token": "64-character random QR token" }`. | `200`, verified booklet and examination-attendance status. The student identity is derived from authentication. |
| GET | `/api/v1/student/notifications` | Optional `page` and `limit`. | `200`, own notifications, unread count, and pagination. |
| PATCH | `/api/v1/student/notifications/:notificationId/read` | UUID `notificationId`; no body. | `200`, own notification with `readAt` set. |
| GET | `/api/v1/evidence/:evidenceId` | UUID `evidenceId`; authenticated student, lecturer, or COD role. | `200`, private file download only after record-level authorization; otherwise `404`. |
| GET | `/api/v1/student/enrollment-options` | No body. | `200`, department course units, assigned lecturers, periods whose admin-configured enrollment window is open, existing enrollment, and request status. |
| POST | `/api/v1/student/enrollment-requests` | `{ "academicPeriodId": "UUID", "courseUnitIds": ["UUID"] }`. | `201`, submitted enrollment requests. |

### Student request and behavior details

- `page` is an integer of at least `1`, default `1`. `limit` is an integer from `1` to `100`, default `10`. Unknown query fields are rejected. These parameters apply to report lists, attendance, and notifications.
- Report submission accepts `academicYear` and maps it to an available academic period. It trims `description` (1-5,000 characters); optional `assessmentComponent` is limited to 100 characters. The student must be enrolled in the selected unit and period and, if supplied, the assessment must belong to the unit. When a lecturer is mapped to that unit and academic year, the report is assigned as `PENDING`, an assignment/history record is created, and an in-app notification is sent to that lecturer in the same transaction. Student submission does not notify the COD; without a unit/year lecturer mapping, it remains `Submitted` for the existing assignment workflow. Duplicate report submissions are currently allowed.
- Report editing accepts optional `assessmentId` (UUID), `assessmentComponent` (1-100 characters), and `description` (1-5,000 characters); at least one field is required and unknown fields are rejected. A replacement assessment must belong to the report's existing course unit. Unit and period cannot be changed through this endpoint. Editing is allowed only in `Submitted`; the update is conditional on the report still being in that state.
- Withdrawal has no request body and is allowed only while the report is `Submitted`. The status change is conditional on the current state and is recorded in status history.
- Appeals require a non-empty `reason` (maximum 5,000 characters) and allow optional `comments` (maximum 2,000 characters). Only a report with status `REJECTED` is eligible, and at most one appeal may be created per report. An owned report row is locked during the duplicate check. No deadline is enforced because one has not been configured; appeal review and decision authority are not implemented by this student submission endpoint.
- Student and lecturer report comment bodies are trimmed and must contain 1-2,000 characters. Students can post clarification comments only to their own report; lecturer comments on an assigned report are student-visible feedback. The API assigns authorship from the authenticated identity. The student read endpoint returns comments marked `isStudentVisible: true` plus comments authored by the requesting student.
- Student marks are always derived from the authenticated user's `StudentProfile`; an optional `academicPeriodId` filters the result. The response includes each mark's assessment, course unit, academic period, value, and version. No student identifier can be supplied to read another student's marks.
- Attendance check-in requires a valid student account, a session course unit matching the department and course in the student's registration number, enrollment in that unit for the session's academic year, and device-reported coordinates inside the configured classroom boundary. Duplicate check-ins are rejected. Only the server-computed verification result is stored; submitted coordinates are not persisted. Browser/device location is client-reported and cannot by itself prevent GPS spoofing.
- A successful CAT attendance check-in creates one `CatSubmission` for the student and assessment in the same transaction as the attendance record and history. Rechecking into another valid session for that same assessment may record its distinct attendance record, but never changes or duplicates the existing CAT submission. Students can only list their own submissions. `LEGACY_REVIEWED` and `LEGACY_UNVERIFIED` identify historical rows whose final outcome cannot be inferred safely.
- A successful EXAM attendance check-in creates an `AttendanceRecord` with `examVerificationStatus: PENDING_REVIEW`, its normal history snapshot, and an audit event in one transaction. EXAM verification is independent of CAT submissions; CLASS attendance has no examination verification state. The responsible session lecturer can make one final decision. Students can list only their own examination records; pre-existing EXAM rows are labeled `LEGACY_UNVERIFIED`.
- Student booklet scans require an allocated booklet for the selected EXAM session. The API derives the student from the authenticated account and rejects another student's QR. Token, assessment/session, enrollment and verification-window checks run server-side. Verification closes at the session end/completion plus its configured `lateGraceMinutes`; after the cutoff scans are rejected. A booklet verified within the post-end grace period records attendance as `LATE`, including when the session was already auto-marked absent. On success, the booklet and the existing or newly created unique `AttendanceRecord` are verified atomically; the response and `GET /exam-attendance` show the refreshed status. A student cannot supply a student or actor ID.
- The raw QR token is returned only by the authorized lecturer allocation or replacement action for printing; it is never returned by student retrieval or stored in the database. QR payloads contain only the opaque token.
- Attendance reads the student's `AttendanceHistory` snapshots, newest sign-in first, including available correction history. Notifications are queried by authenticated user ID, newest first, and include `readAt`, linked report summary when available, and an unread count. Mark-as-read is idempotent and owner-scoped; another user's notification returns `404`.
- Student registration numbers use `LLCC/DDDDD/YY`: two department-initial letters, the department's two-digit course identifier, a five-digit student number, and an admission year from `13` through the current year (for example `IN16/00111/26`). The department and course must exist. Enrollment options, existing enrollment/request details, and report options are restricted to units in both the encoded department and course. Enrollment requests require an active, approved lecturer assignment. Only academic periods whose administrator-configured enrollment opening and closing dates contain the current time are offered. Course units remain browseable outside an open enrollment window, but requests are rejected until enrollment opens. The API independently enforces the course and enrollment-window restrictions on every request submission. The student can request multiple course units for one period in one submission; duplicate, pending, approved, and already-enrolled requests are rejected or omitted as appropriate.

Validation failures return `400`; missing profile or out-of-scope records return `404`; invalid enrollment/assessment relations return `422`; and state conflicts such as editing or withdrawing a non-`Submitted` report, appealing an ineligible report, or submitting a duplicate appeal return `409`. Successful list responses use the standard `{ success, message, count, data, pagination }` envelope; notification lists also include `unreadCount`. Successful writes and reads use `{ success, message, data }` with `200` or `201` as shown above.

Examples:

```http
POST /api/v1/student/reports
Content-Type: application/json

{"courseUnitId":"<uuid>","academicPeriodId":"<uuid>","assessmentId":"<uuid>","assessmentComponent":"CAT 1","description":"My CAT 1 mark is missing."}
```

```http
PATCH /api/v1/student/reports/{reportId}
Content-Type: application/json

{"assessmentComponent":"CAT 2","description":"My CAT 2 mark is missing."}
```

```http
POST /api/v1/student/reports/{reportId}/comments
Content-Type: application/json

{"body":"I submitted the assessment on the scheduled date."}
```

```http
POST /api/v1/student/reports/{reportId}/appeals
Content-Type: application/json

{"reason":"The rejection did not consider my submitted evidence.","comments":"Please review the record."}
```

```http
PATCH /api/v1/student/notifications/{notificationId}/read
```

### Lecturer

All routes below are mounted under `/api/v1/lecturer`. Routes require a valid authenticated user with the `lecturer` role, except the enrollment-request inbox and decision routes, which accept either `lecturer` or `cod`. The lecturer identity is derived from the authenticated user; clients must not supply a lecturer profile ID to determine ownership. Report and attendance-session access is restricted to the authenticated lecturer's assigned records. Records outside that scope return `404`.

| Method | Path | Request | Success |
|---|---|---|---|
| GET | `/api/v1/lecturer/course-units` | No body. | `200`, course units assigned to the authenticated lecturer, including department details. |
| GET | `/api/v1/lecturer/departments` | No body. | `200`, departments containing the lecturer's assigned units. |
| GET | `/api/v1/lecturer/notifications` | Optional `page`, `limit` (maximum 100), and `status` (`all`, `unread`, or `read`). | `200`, authenticated lecturer's notifications, unread count, and pagination. |
| PATCH | `/api/v1/lecturer/notifications/:notificationId/read` | UUID `notificationId`; no body. | `200`, own notification with `readAt` set. |
| PATCH | `/api/v1/lecturer/notifications/read-all` | No body. | `200`, number of the lecturer's unread notifications marked read. |
| GET | `/api/v1/lecturer/enrollment-requests` | Optional `status` (`PENDING`, `APPROVED`, or `REJECTED`); returns up to 200 records. | `200`, requests for course units assigned to the authenticated lecturer. |
| POST | `/api/v1/lecturer/enrollment-requests/decision` | `{ "requestIds": ["UUID"], "decision": "APPROVE" or "REJECT" }`. | `200`, updated requests and enrollment records for approvals. |
| GET | `/api/v1/lecturer/course-units/:courseUnitId/assessments` | UUID `courseUnitId`; required `type` query (`CAT` or `EXAM`). | `200`, matching assessments for a course unit assigned to the authenticated lecturer. |
| GET | `/api/v1/lecturer/marks/options` | No body. | `200`, active assigned course units, matching academic periods, and assessments. |
| GET | `/api/v1/lecturer/assessments/:assessmentId/marks` | UUID `assessmentId`; required UUID `academicPeriodId` query. | `200`, enrolled roster, existing official marks, and attendance eligibility/status, limited to an active assignment for that period's academic year. |
| POST | `/api/v1/lecturer/assessments/:assessmentId/marks` | `{ "academicPeriodId": "UUID", "marks": [{ "studentProfileId": "UUID", "value": 82 }] }`; whole-number values and 1-1,000 unique students. | `201`, transactionally created official marks. Every student must have an eligible recorded attendance session; EXAM attendance must also be `VERIFIED`. Ineligible students or decimal values reject the batch; a duplicate mark returns `409`; existing marks are never overwritten. |
| GET | `/api/v1/lecturer/cat-submissions` | Optional `page`, `limit` (maximum 100), `status`, `courseUnitId`, and `assessmentId`. | `200`, submissions created by CAT sessions owned by the authenticated lecturer. |
| GET | `/api/v1/lecturer/cat-submissions/:submissionId` | UUID `submissionId`; no body. | `200`, submission, CAT session/check-in, assessment, student, academic year, and decision information. |
| POST | `/api/v1/lecturer/cat-submissions/:submissionId/decision` | `{ "decision": "VERIFY", "comments": "Optional" }` or `{ "decision": "REJECT", "reason": "Required" }`. | `200`, final verified/rejected submission. Only `PENDING_REVIEW` can be decided. |
| POST | `/api/v1/lecturer/cat-submissions/bulk-decision` | 1-100 unique `submissionIds` and a `decision` (`VERIFY` with optional `comments`, or `REJECT` with required `reason`). | `200`, count and final submissions. The full batch is committed atomically; any missing, out-of-scope, or already-decided submission rejects the batch. |
| GET | `/api/v1/lecturer/exam-attendance` | Optional `page`, `limit` (maximum 100), `status`, `courseUnitId`, and `assessmentId`. | `200`, paginated EXAM attendance records for sessions owned by the authenticated lecturer, including attendance and verification statuses separately. |
| GET | `/api/v1/lecturer/exam-attendance/:recordId` | UUID `recordId`; no body. | `200`, authorized attendance, student, EXAM assessment, session, and decision details. |
| POST | `/api/v1/lecturer/exam-attendance/:recordId/decision` | `{ "decision": "VERIFY", "comments": "Optional" }` or `{ "decision": "REJECT", "reason": "Required" }`. | `200`, final verified/rejected attendance record. Only pending EXAM records in the lecturer's own sessions can be decided; repeats conflict. |
| POST | `/api/v1/lecturer/exam-attendance/bulk-decision` | 1-100 unique `recordIds` and a `decision` (`VERIFY` with optional `comments`, or `REJECT` with required `reason`). | `200`, count and final attendance records. The full batch is committed atomically; any missing, out-of-scope, or already-decided record rejects the batch. |
| POST | `/api/v1/lecturer/exam-booklets/sessions/:sessionId/allocate` | No body. | `200`, creates any missing enrolled-student allocations. Newly created rows include a one-time `qrToken` for printing; existing allocations have no token returned. |
| POST | `/api/v1/lecturer/exam-booklets/sessions/:sessionId/scan/preview` | `{ "token": "64-character random QR token" }`. | `200`, allocation identity details for the session lecturer to compare physically; invalid or mismatched QR attempts are audited. |
| POST | `/api/v1/lecturer/exam-booklets/sessions/:sessionId/scan` | `{ "token": "64-character random QR token", "identityConfirmed": true }`. | `200`, verified booklet and attendance after explicit identity confirmation. |
| POST | `/api/v1/lecturer/exam-booklets/sessions/:sessionId/manual-lookup` | `{ "studentNumber": "...", "identityConfirmed": true }`. | `200`, verified existing allocation when the QR is damaged; lookup does not bypass enrollment/session checks and is audited. |
| GET | `/api/v1/lecturer/exam-booklets/sessions/:sessionId/scans` | Optional `page` and `limit` (maximum 100). | `200`, scan and exception ledger for the lecturer's session. |
| POST | `/api/v1/lecturer/exam-booklets/:bookletId/replacements` | `{ "reason": "..." }`. | `201`, replacement booklet with a one-time QR token. Only the session lecturer may approve through this route. |
| GET | `/api/v1/lecturer/students` | Optional `page`, `limit` (maximum 100), and comma-separated `departmentIds`. | `200`, students in assigned course units, sorted and grouped by course unit. |
| GET | `/api/v1/lecturer/reports` | Optional pagination and supported report filters. No body. | `200`, assigned reports and pagination. |
| GET | `/api/v1/lecturer/reports/:reportId` | UUID `reportId`; no body. | `200`, individual assigned report with CAT/exam attendance checks and class-attendance percentage for the report's academic year. Missing assessment attendance is `Unknown` unless a completed matching session exists, in which case no student check-in is shown as `Not present`. The class percentage is advisory, counts `LATE` as attended, and uses the configured attendance threshold (80% by default). |
| GET | `/api/v1/lecturer/reports/:reportId/comments` | UUID `reportId`; no body. | `200`, comments associated with the report. |
| POST | `/api/v1/lecturer/reports/:reportId/comments` | UUID `reportId`; validated comment payload. | `201`, created comment. |
| POST | `/api/v1/lecturer/reports/:reportId/decision` | UUID `reportId`; validated approval or rejection decision payload. | `200`, updated report decision. |
| POST | `/api/v1/lecturer/reports/:reportId/escalate` | UUID `reportId`; `{ "reason": "..." }` with a trimmed 1-2,000 character reason. Requires an assigned lecturer decision of `APPROVED` or `REJECTED`. | `200`, report status `ESCALATED` and escalation history. |
| POST | `/api/v1/lecturer/reports/:reportId/corrections` | UUID `reportId`; `{ "proposedValue": 75, "reason": "..." }` with a nonnegative whole-number mark. A matching PRESENT/ATTENDED/LATE assessment-session record is required; EXAM attendance must also be VERIFIED. | `201`, submitted correction proposal. |
| GET | `/api/v1/lecturer/reports/:reportId/corrections` | UUID `reportId`; no body. | `200`, correction decision history for the assigned report. |
| POST | `/api/v1/lecturer/attendance/sessions` | Attendance session details: `sessionType`, `courseUnitId`, `classroomId`, optional `assessmentId`, `startsAt`, `endsAt`, and optional integer `lateGraceMinutes` from 0 to 60 (defaults to 10). | `201`, created session and generated QR token, including its late-grace setting. Check-ins are marked `PRESENT` through `startsAt + lateGraceMinutes`; later check-ins before the session closes are `LATE`. |
| GET | `/api/v1/lecturer/attendance/sessions` | Optional `page`, `limit`, `courseUnitId`, `sessionType`, and `status`. No body. | `200`, lecturer's attendance sessions and pagination. |
| GET | `/api/v1/lecturer/attendance/sessions/:sessionId` | UUID `sessionId`; no body. | `200`, individual attendance session. |
| POST | `/api/v1/lecturer/attendance/sessions/:sessionId/start` | UUID `sessionId`; no body. | `200`, session with `active` status. |
| POST | `/api/v1/lecturer/attendance/sessions/:sessionId/attendance-link` | UUID `sessionId`; no body. Active session owned by the lecturer. | `200`, newly generated short-lived rotating QR token plus `expiresAt` and `challengeTtlSeconds`; the previous challenge is invalidated. |
| PATCH | `/api/v1/lecturer/attendance/sessions/:sessionId/end-time` | UUID `sessionId`; `{ "endsAt": "ISO datetime with timezone offset" }`. Active session only; end time must be later than its current end and the current time. | `200`, updated session end time. |
| POST | `/api/v1/lecturer/attendance/sessions/:sessionId/end` | UUID `sessionId`; no body. | `200`, session with `completed` status. |
| GET | `/api/v1/lecturer/attendance/sessions/:sessionId/records` | UUID `sessionId`; no body. | `200`, the session's full enrolled-student roster for its academic year. Each row includes the student, enrolled academic periods, attendance status, check-in time, and location-verification status. Active sessions create explicit `ABSENT` records for enrolled students without check-ins when they are completed. Only the lecturer who owns the session can retrieve it. |

### Lecturer request and behaviour details

- Enrollment-request review is restricted to the lecturer assigned to the course unit for the academic period's year and the COD designated for the course department. A bulk decision applies only to supplied pending requests within the reviewer's scope; already-decided or out-of-scope requests are not silently changed. Approval creates the corresponding `UnitEnrollment` records, and decisions notify affected students.
- A lecturer's assigned-course-unit list and assessment access cover current-year mappings. Student rosters are additionally restricted to enrollment periods whose academic year matches the lecturer's unit assignment.
- Department selection happens in lecturer registration step 2, not in the signed-in lecturer portal. The primary department's COD approves the account; CODs for any additional selected departments can approve or reject their membership requests after account approval. Membership allows a COD to assign the lecturer to course units there but does not itself grant student access. Student-list department filters remain constrained to the lecturer's assigned course units.

#### 1. Authentication and ownership

- All Lecturer Module endpoints require authentication and the `lecturer` role.
- The lecturer profile is resolved using the authenticated user's identity.
- Clients must not provide a lecturer profile ID to access another lecturer's records.
- Lecturers can only retrieve reports and attendance sessions within their permitted ownership or assignment scope.
- An attendance session belonging to another lecturer is not accessible through the individual session endpoint.

#### 2. Missing-mark report management

- The report listing endpoint retrieves reports assigned to the authenticated lecturer.
- Individual report retrieval uses a valid report UUID.
- Comments are associated with the relevant report.
- Comment submission is validated to reject missing, empty, or whitespace-only comments.
- Leading and trailing whitespace is trimmed.
- Comments must contain between 1 and 2,000 characters.
- The lecturer's identity is derived from authentication rather than supplied by the client.
- CAT submissions are available only to the lecturer who owns the linked CAT attendance session. The session was created only after an active course-unit assignment was checked for the academic year derived from `startsAt`; students must also be enrolled in that unit for that year at check-in. The API validates the assessment is CAT and matches the session course unit.
- The review endpoint accepts only `VERIFY` or `REJECT`. Verification comments are optional; rejection requires a trimmed 1-2,000 character reason. Decisions are conditional on `PENDING_REVIEW`; duplicate or concurrent decisions return `409`. The final decision actor/time, audit event, and student notification are committed together.
- CAT submission creation, attendance record/history, audit event, and lecturer notification-outbox entry are committed in the same transaction. The assessment/student unique constraint prevents duplicates; an existing rejected submission is not reset by another session check-in.
- Booklet allocation and session-scan routes are scoped to the lecturer owning the EXAM session and rate limited. Invigilator preview reveals student allocation details only to that lecturer. Preview, scan, and manual lookup are available only through the session-end grace cutoff; scans require `identityConfirmed: true`, and manual lookup requires the same confirmation, a student number, and an existing active allocation.
- The scan ledger records actor/user role, method, outcome, time and exception code without storing submitted QR tokens. Successful scans write the `AttendanceRecord` actor to the new generic user foreign key and leave `examVerifiedByLecturerId` untouched. Existing lecturer decision fields remain unchanged when a booklet scan supplements an already verified record; a lecturer-rejected record cannot be overwritten.
- Replacement preserves the original allocation and scan history, retires the old token hash, records approver and required reason, and creates a new token. The designated active COD may approve replacement through `POST /api/v1/cod/exam-booklets/:bookletId/replacements`; authorization is checked against the booklet's department.
- Report decisions support approval and rejection.
- A lecturer may escalate only their assigned report after an `APPROVED` or `REJECTED` decision. Escalation records `APPROVED`/`REJECTED` → `ESCALATED` status history and a `REPORT_ESCALATED` audit event in one transaction; the lecturer decision history remains unchanged.
- Appeals following a lecturer's rejection are handled by the COD module, not the Lecturer Module.
- Initial marks require an active, approved lecturer profile and an active `CourseUnitLecturer` assignment for the September–August academic year derived from the selected period's `startsAt`. Each student must have a matching `UnitEnrollment` and a matching assessment-session attendance record with status `PRESENT`, `ATTENDED`, or `LATE`; EXAM records must additionally have `examVerificationStatus: VERIFIED`. Unqualified students show `**` in the lecturer's initial-mark box; this is a display-only incomplete marker and is never stored as a mark. New marks must be whole numbers between zero and the assessment's configured maximum. Existing marks, including historical decimal values, are preserved. The batch runs in one transaction, records one audit event per mark, and does not overwrite existing marks.
- A lecturer may propose a correction only for an approved report assigned to them, with a configured assessment matching the report's course unit, a matching student enrollment, and eligible attendance for that assessment session. EXAM attendance must also be VERIFIED. Proposed values must be nonnegative whole numbers. The proposal captures the current mark, original value, and version, or a verified no-mark baseline. Only one proposal can be pending per report; a later proposal is allowed after a decision. Proposal submission audits the actor/value and enqueues a notification to the active designated COD.
- COD correction review derives department scope from the report's course unit and requires an active designated COD. Approval rechecks eligible attendance and the whole-number value, then applies the proposal only if the captured mark/version is still current, or creates a mark only if the verified baseline recorded that none existed. Rejection requires comments and leaves the mark unchanged. A status-conditional transaction records the reviewer, decision, final value where applicable, audit event, and deduplicated notifications to the student and proposing lecturer. Legacy proposals without a verified baseline or with a fractional value cannot be approved; reject with an explanation and request a new proposal.
- Mark-correction proposals are submitted separately from report decisions. Proposal submission does not directly modify an existing official mark.

#### 3. Attendance session management

The Lecturer Module uses one unified attendance-session API for three session types:

| Session type | Description | Assessment requirement |
|---|---|---|
| `CLASS` | Regular classroom attendance. | No assessment required. |
| `CAT` | Continuous Assessment Test attendance. | Existing registered CAT assessment required. |
| `EXAM` | Examination attendance. | Existing registered EXAM assessment required. |

Attendance session creation accepts the following fields:

| Field | Requirement | Description |
|---|---|---|
| `sessionType` | Required | `CLASS`, `CAT`, or `EXAM`. |
| `courseUnitId` | Required | UUID of the selected course unit. |
| `classroomId` | Required | UUID of the registered classroom. |
| `assessmentId` | Conditional | Required for CAT and EXAM; must not be supplied for CLASS. |
| `startsAt` | Required | Valid ISO datetime with timezone offset. |
| `endsAt` | Required | Valid ISO datetime with timezone offset, later than `startsAt`. |

Additional business rules:

- The lecturer must be assigned to the selected course unit.
- The classroom must exist and be active.
- A CAT session must reference an existing CAT assessment.
- An EXAM session must reference an existing EXAM assessment.
- The selected assessment must belong to the selected course unit.
- A CLASS session must not reference an assessment.
- An end time is required for every new session. The backend completes scheduled or active sessions after their end time; an active lecturer may move the end time later before it expires.
- The session is created with the initial `scheduled` status.
- Attendance sessions are associated with registered classrooms to support GPS-based location verification.
- Starting a session generates a fresh 256-bit attendance-link token. Lecturers can generate a replacement link for an active session after a reload; only a hash is stored, and issuing a replacement invalidates the previous QR/link. The QR/link opens the student check-in page and is accepted only while the session is active and within its scheduled time window.

CLASS check-in retains its existing presence/history behavior. CAT check-in additionally creates the separate `CatSubmission` lifecycle. EXAM check-in sets an independent pending verification status on its `AttendanceRecord`; the session-owning lecturer verifies or rejects it. A decision records reviewer/time and optional verification comments or required rejection reason, and commits its audit event and student notification-outbox event atomically.
- A backend expiry check runs every 15 seconds and marks scheduled/active sessions with a passed end time as `completed`, clearing the check-in token. When an active session is completed automatically or manually, enrolled students for that session's academic year without check-ins receive `ABSENT` attendance records and history snapshots; previously recorded attendance is preserved. Scheduled sessions that were never started are completed without marking students absent. Student check-in also rejects a session at or after its end time, even before the next expiry pass.

#### 4. Attendance listing and retrieval

The attendance-session listing endpoint supports filtering by:

- `courseUnitId`
- `sessionType`
- `status`

Pagination uses:

- `page`: integer of at least `1`, default `1`.
- `limit`: integer from `1` to `100`, default `10`.

The listing response includes attendance sessions, their relevant course unit, classroom and assessment information where available, record counts, and pagination metadata.

The individual session endpoint retrieves a session only when it belongs to the authenticated lecturer.

#### 5. QR-code and GPS attendance workflow

All three attendance types (`CLASS`, `CAT`, and `EXAM`) are designed to use QR-code and GPS-based verification.

**QR-code workflow:**

1. The lecturer creates or starts an attendance session.
2. The backend generates a cryptographically secure random rotating challenge.
3. The backend stores only the SHA-256 challenge hash and a short expiration timestamp.
4. The lecturer UI automatically rotates the challenge before expiration and displays the remaining validity.
5. The student scans or opens the currently displayed QR challenge.
6. The backend rejects expired, replaced, fabricated, and session-mismatched challenges.

**GPS workflow:**

1. The attendance session is associated with a registered classroom.
2. The Student Module obtains the student's coordinates, subject to device permission.
3. The student's location is checked against the registered classroom location.
4. The location verification result contributes to attendance validation.

**Module responsibilities:**

| Responsibility | Module |
|---|---|
| Create attendance sessions | Lecturer |
| Generate and securely store QR tokens | Backend attendance service |
| Display QR-code images | Frontend |
| Scan QR codes | Student |
| Submit QR tokens | Student |
| Collect and submit GPS coordinates | Student |
| Verify student attendance submissions | Student-side attendance backend |
| View attendance sessions | Lecturer |
| View attendance records | Lecturer |

GPS is an additional verification mechanism, not conclusive proof of physical presence. Location readings can be inaccurate or manipulated. For CLASS, CAT, and EXAM QR check-ins, the server requires a fresh timestamp and accuracy estimate, rejects readings above the configured `ATTENDANCE_GPS_MAX_ACCURACY_METERS` threshold, and compares the reported point to the administrator-configured classroom boundary. Coordinates and raw accuracy evidence are not stored in attendance records. Exam-booklet scans do not collect GPS and remain marked as not location verified.

The Lecturer Module's session creation, listing, individual retrieval, and enrolled-student attendance roster endpoints are implemented. The lecturer attendance-list page separates CLASS, CAT, and EXAM sessions and shows both recorded attendees and enrolled students without a check-in.

#### 6. CAT submission review

The CAT submission endpoints listed above are implemented separately from attendance session management. Successful CAT check-in creates the submission; only the lecturer who owns its CAT attendance session can review it. The COD's CAT information remains read-only.

#### 7. Examination attendance verification

The examination attendance endpoints listed above review `AttendanceRecord` entries created by successful EXAM session check-ins. They are separate from `CatSubmission`: only records attached to an EXAM session and matching EXAM assessment for the same course unit are reviewable. The session-owning lecturer can decide a pending record once; students see their own verification outcome and rejection reason. CLASS attendance keeps its existing behavior and does not use either review lifecycle.

### Validation and response behaviour

- Request payloads and route parameters are validated before controller execution.
- Report and attendance-session identifiers must be valid UUIDs.
- Invalid request data returns `400`.
- Missing authentication returns `401`.
- Missing lecturer profile or records outside the lecturer's permitted scope return `404`.
- Business-rule or state conflicts are returned using the appropriate application error status.
- Unexpected server or database errors are handled by the application's error middleware.

Successful list responses follow the standard response envelope:

```json
{
  "success": true,
  "message": "Request completed successfully.",
  "count": 0,
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "totalPages": 0
  }
}
```

Successful individual reads and writes follow the standard response envelope:

```json
{
  "success": true,
  "message": "Request completed successfully.",
  "data": {}
}
```

The attendance session creation response additionally provides the generated QR token alongside the created session.

### Implementation status

| Feature | Status |
|---|---|
| Retrieve assigned missing-mark reports | Implemented |
| Retrieve individual missing-mark reports | Implemented |
| Retrieve report comments | Implemented |
| Add investigation comments | Implemented |
| Submit approval/rejection decisions | Implemented |
| Submit mark-correction proposals | Implemented |
| Create CLASS, CAT, and EXAM sessions | Implemented |
| List attendance sessions | Implemented |
| Retrieve individual attendance sessions | Implemented |
| Start attendance sessions | Implemented |
| End attendance sessions | Implemented |
| Retrieve attendance records | Implemented |
| Retrieve complete enrolled rosters per session, including absentees | Implemented |
| Student QR-code scanning and submission | Implemented |
| Student GPS collection and configured-boundary verification | Implemented |
| CAT submission review | Implemented |
| Examination-specific academic review | Not confirmed |

**Integration note:** This API reference describes the Lecturer Module development record. Before integrating, confirm the exact request payload fields and response structures against the corresponding validation schemas and controllers. Also confirm that the routes have been merged into the shared `develop` branch before treating them as available to other modules.

---

**Module:** Lecturer Module  
**Project:** Web Based Missing Marks Management System  
**Base Path:** `/api/v1/lecturer`

### COD / Academic Officer

The notification routes below are restricted to the authenticated COD and only access notifications addressed to that user.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/cod/notifications` | List notifications; optional `page`, `limit` (maximum 100), and `status` (`all`, `unread`, or `read`); includes unread count and pagination. |
| PATCH | `/api/v1/cod/notifications/:notificationId/read` | Mark the COD's own notification read. |
| PATCH | `/api/v1/cod/notifications/read-all` | Mark all unread notifications for the COD as read in one operation. |
| GET | `/api/v1/cod/lecturer-department-requests` | List pending additional-department membership requests for approved lecturers in the authenticated COD's designated departments. |
| PATCH | `/api/v1/cod/lecturer-department-requests/:id` | Approve or reject a department membership request; body contains `status` (`APPROVED` or `REJECTED`). Only the designated COD can decide. |
| GET | `/api/v1/cod/enrollment-requests` | List up to 200 requests in the authenticated COD's designated department(s); optional `status` (`PENDING`, `APPROVED`, or `REJECTED`). |
| POST | `/api/v1/cod/enrollment-requests/decision` | Bulk approve or reject pending in-scope requests; body contains `requestIds` and `decision` (`APPROVE` or `REJECT`). |
| GET | `/api/v1/cod/reports` | List reports in designated departments; optional `departmentId`, `page`, `limit`, `sort`, and `status` (`ESCALATED` or `OUTSTANDING`). `OUTSTANDING` excludes approved, rejected, and withdrawn reports. |
| GET | `/api/v1/cod/departments` | List departments currently designated to the authenticated COD. |
| GET | `/api/v1/cod/course-units` | List course units created for one designated department. Requires `departmentId`; supports `page` and `limit`. |
| GET | `/api/v1/cod/students` | List registered students for one designated department whose registration-number prefix matches its configured initials. Requires `departmentId`; supports `page` and `limit`. |
| GET | `/api/v1/cod/lecturers` | List active, approved lecturers registered under one designated department. Requires `departmentId`; supports `page` and `limit`. |
| POST | `/api/v1/cod/course-units/:courseUnitId/lecturers` | Assign an active, approved lecturer who is a member of the designated department to that department's course unit for the current academic year. Body: `{departmentId, lecturerProfileId}`; the server determines the academic year. A unit can have only one lecturer assignment per academic year. |
| POST | `/api/v1/cod/exam-booklets/:bookletId/replacements` | `{ "reason": "..." }`; approve a replacement only when the authenticated COD is the active designated COD for the booklet's department. Returns a one-time replacement token. |
| GET | `/api/v1/cod/mark-corrections` | Optional `departmentId`, `status` (`PENDING_REVIEW`, `APPROVED`, or `REJECTED`), `page`, and `limit`; only designated departments are returned. |
| GET | `/api/v1/cod/mark-corrections/:correctionId` | Retrieve a correction, captured mark snapshot, report, assessment and decision history within an authorized department. |
| POST | `/api/v1/cod/mark-corrections/:correctionId/decision` | `{ "decision": "APPROVE" or "REJECT", "comments": "..." }`; comments required for rejection and optional for approval. |
| GET | `/api/v1/cod/pending-lecturer-approvals` | List pending lecturer registrations assigned to this designated COD. |
| PATCH | `/api/v1/cod/lecturer-approvals/:id` | Approve or reject a lecturer registration in the COD's department; body contains `status`. |
| GET | `/api/v1/cod/reports/:id` | Retrieve an unresolved report in an authorized department and linked application records, including lecturer-decision history, escalation reason, report-scoped status/audit history and safe evidence metadata when present. |
| GET | `/api/v1/cod/reports/:id/comments` | List comments only for an escalated report in the authorized department. |
| POST | `/api/v1/cod/reports/:id/comments` | Add a private staff comment to an escalated report. |
| POST | `/api/v1/cod/reports/:id/decision` | Record final approval or rejection of an escalated report; body contains `decision` (`APPROVE` or `REJECT`) and `reason`. |
| POST | `/api/v1/cod/reports/:id/reassign` | Reassign an unresolved report to a lecturer actively assigned to its course unit for the academic year derived from the period's `startsAt`; body contains `lecturerProfileId` and a required `reason`. Only a designated COD for the report's department may reassign it. |
| GET | `/api/v1/cod/appeals` | List appeals within the authorised scope. |
| GET | `/api/v1/cod/appeals/:appealId` | Retrieve an appeal in the authorised department scope. |
| POST | `/api/v1/cod/appeals/:appealId/decision` | Decide a scoped appeal. |
| GET | `/api/v1/cod/appeals/overdue` | List overdue appeals. |
| GET | `/api/v1/cod/special-cases` | List departmental special cases. |
| GET | `/api/v1/cod/special-cases/:caseId` | Retrieve a scoped special case. |
| POST | `/api/v1/cod/special-cases/:caseId/decision` | Decide a scoped special case. |
| GET | `/api/v1/cod/special-cases/overdue` | List overdue special cases. |
| GET | `/api/v1/cod/special-case-scheduling-config` | List scheduling periods for departments designated to the caller. |
| PUT | `/api/v1/cod/special-case-scheduling-config/:departmentId` | Create or update that department's lecturer scheduling period. |
| GET | `/api/v1/cod/special-case-categories` | List categories available to a designated COD. |
| POST | `/api/v1/cod/special-case-categories` | Create a category for an authorised department. |
| PATCH | `/api/v1/cod/special-case-categories/:id` | Update a category for an authorised department. |

COD report routes require authentication, the `cod` role, and designated-department authorization. The detail response includes linked enrollment and, when the report is linked to an assessment in the same course unit, the student's CAT submission and assessment-attendance records. These are application records and are not represented as independently verified official university records. Missing application records do not establish that an academic event did not occur. The current schema does not link class attendance sessions to an academic period, so class attendance is not included in report-period review detail.

Mark correction review additionally requires the COD to be active, designated, and a member of the report's department. Both self-review and review by a lecturer are permitted only when that user independently has designated-COD authority. The database enforces one official mark per enrollment/assessment and one pending correction per report; a PostgreSQL trigger also enforces assessment/enrollment course-unit consistency. The mark migration has been created but is not applied by this implementation.

COD comment creation accepts `{ "body": "..." }`; the trimmed body must contain 1-2,000 characters. The API derives authorship from the authenticated user, stores COD comments as staff-private, and creates the comment and a `COD_REPORT_COMMENT_ADDED` audit event in one transaction. Audit metadata contains the new comment ID and does not contain its text.

COD escalated report listing uses `GET /api/v1/cod/reports?status=ESCALATED`; outstanding reports can be listed with `status=OUTSTANDING`. COD final decisions use the separate decision endpoint and require a 1-2,000 character reason. The API records `ESCALATED` → `APPROVED`/`REJECTED`, actor, reason and timestamp in report status history and records `COD_REPORT_DECISION_RECORDED` in the audit log in one transaction. Conditional status updates reject repeated or concurrent decisions with a conflict response. Reassignment requires a 1-2,000 character reason and a currently active lecturer assignment for the report's course unit and period-derived academic year; reassignment preserves prior assignment and status history and records actor-attributed audit data. Reports with an open appeal or special case cannot be reassigned.

The decision sequence remains append-only in status history: lecturer decision (`PENDING` → `APPROVED`/`REJECTED`), lecturer escalation (`APPROVED`/`REJECTED` → `ESCALATED`), then COD final decision (`ESCALATED` → `APPROVED`/`REJECTED`). COD detail identifies the lecturer decision separately from any later final decision. Evidence details, when present, contain metadata only and omit `storageKey`; file upload, viewing and retrieval are deferred until a storage approach is agreed. COD does not review actual document contents through this API.

Separate workflow issue: student submission currently creates `Submitted`, while the lecturer decision endpoint requires `PENDING`; no transition between these states is implemented. Feature 4 does not change student or lecturer decision behavior. This requires separate approval and implementation.

### Departmental attendance and discrepancy workflow

All COD attendance endpoints require authentication, the `cod` role, and current designated-COD membership in the department derived through the attendance source's course unit. They do not infer absences from missing rows. Session attendance, assessment attendance and attempts are returned as separate source types.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/cod/attendance-records` | Paginated session attendance; supports department, course unit, student, status and date filters. |
| GET | `/api/v1/cod/assessment-attendance` | Paginated assessment attendance using supported scope filters. |
| GET | `/api/v1/cod/attendance-attempts` | Paginated attendance attempts; attempts are not confirmed attendance. |
| GET | `/api/v1/cod/attendance-records/:id/history` | Retrieve the linked snapshot and correction ledger for an authorized record. |
| GET | `/api/v1/cod/attendance-discrepancies/:id/audit` | Retrieve allowlisted COD audit events after visibility and provenance checks. |
| GET | `/api/v1/cod/attendance-summary` | Return separate source totals and correction/discrepancy totals. |
| GET | `/api/v1/cod/attendance-statistics` | Return status/outcome counts and source-specific rates. |
| GET | `/api/v1/cod/attendance-discrepancies` | Paginated departmental discrepancy queue. |
| GET | `/api/v1/cod/attendance-discrepancies/:id` | Retrieve a visible discrepancy and its source. |
| GET | `/api/v1/cod/attendance-discrepancies/:id/decisions` | Retrieve append-only decision history. |
| POST | `/api/v1/cod/attendance-discrepancies/:id/decisions` | Record a COD decision. Authorization requires an earlier recommendation. |
| POST | `/api/v1/cod/attendance-discrepancies/:id/revalidate-legacy-authorization` | Revalidate a legacy authorization with no source-status snapshot and record a fresh authorization. |

Student discrepancy workflow routes are protected by student authentication and scope sources and records to the authenticated student's own profile:

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/student/attendance-discrepancies` | Submit a discrepancy for exactly one of the student's attendance sources. |
| GET | `/api/v1/student/attendance-discrepancies` | List the student's own submissions. |
| GET | `/api/v1/student/attendance-discrepancies/:id` | Retrieve one of the student's submissions. |
| POST | `/api/v1/student/attendance-discrepancies/:id/clarifications` | Respond to the latest clarification request as the original student reporter. |

Lecturer discrepancy workflow routes are protected by lecturer authentication and verify course-unit assignment and reporter/reviewer ownership:

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/lecturer/attendance-discrepancies` | Submit a discrepancy for an assigned attendance source directly to COD review. |
| GET | `/api/v1/lecturer/attendance-discrepancies` | List assigned student submissions awaiting review and the lecturer's own submissions. |
| GET | `/api/v1/lecturer/attendance-discrepancies/:id` | Retrieve a visible assigned or self-reported discrepancy. |
| POST | `/api/v1/lecturer/attendance-discrepancies/:id/review` | Forward a student submission to COD or reject it with an explanation. |
| POST | `/api/v1/lecturer/attendance-discrepancies/:id/clarifications` | Respond to the latest clarification request as the original lecturer reporter. |

The Admin correction route is protected by administrator authentication and role authorization:

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/admin/attendance-corrections` | Apply an eligible COD-authorized correction to a session attendance record. |

Malformed historical rows that fail recognized integrity checks are omitted from the returned page and counted in `integrity.skippedRecords`; pagination totals still count all matching source-scoped rows, so a page may contain fewer items. Unexpected database and application errors fail the request.

Only one active discrepancy may exist for the same student and attendance source across student and lecturer submissions. A duplicate submission returns `409 Conflict`. `PENDING_LECTURER_REVIEW`, `PENDING_COD_REVIEW`, `CLARIFICATION_REQUESTED`, `CORRECTION_RECOMMENDED` and `CORRECTION_AUTHORIZED` are active; authorization remains active until an Admin applies the correction. `CONFIRMED`, `REJECTED`, `LECTURER_REJECTED` and `CORRECTION_APPLIED` are terminal, after which a new discrepancy may be submitted.

Students submit their own discrepancy through `POST /api/v1/student/attendance-discrepancies` with exactly one source ID and a description, then monitor their own submissions through `GET /api/v1/student/attendance-discrepancies` and `GET /api/v1/student/attendance-discrepancies/:id`. Student submissions enter lecturer review. Lecturers use `POST /api/v1/lecturer/attendance-discrepancies` for assigned course-unit sources and submit directly to COD review; `GET /api/v1/lecturer/attendance-discrepancies` and `GET /api/v1/lecturer/attendance-discrepancies/:id` expose only assigned review work or the lecturer's own clarification requests. An assigned lecturer reviews a student report through `POST /api/v1/lecturer/attendance-discrepancies/:id/review` with `FORWARD_TO_COD` or `REJECT` and an explanation. Original reporters respond through `POST /api/v1/{student|lecturer}/attendance-discrepancies/:id/clarifications`; each response is linked to the latest clarification decision.

COD recommendation and authorization are separate append-only decisions. Authorization records the source status observed at authorization and never changes attendance. Older authorizations without that snapshot require the currently designated active COD to use `POST /api/v1/cod/attendance-discrepancies/:id/revalidate-legacy-authorization` with an explanation. Revalidation checks the original authorization history, discrepancy provenance, source ownership and current source eligibility, then records a fresh source-status snapshot linked to the original authorization without changing attendance. An authorized Admin applies supported session-record corrections through `POST /api/v1/admin/attendance-corrections` with the fresh `discrepancyDecisionId`, `correctedStatus` (`PRESENT`, `ABSENT`, or `LATE`) and `reason`. The transaction verifies the source still has the captured status, updates the current `AttendanceRecord`, adds a linked `AttendanceCorrection`, updates discrepancy state and writes an audit event; the existing `AttendanceHistory` snapshot is preserved. Assessment-attendance and attempt corrections are not supported by the current correction model.

### Administrator

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/users` | List users within administrative permissions. |
| POST | `/api/v1/admin/users` | Create a user account. |
| PATCH | `/api/v1/admin/users/:id` | Update permitted account fields. |
| GET | `/api/v1/admin/pending-staff-accounts` | List department-registered lecturer applications awaiting approval. |
| PATCH | `/api/v1/admin/users/:id/approval` | Approve or reject a lecturer application after department registration; body contains only `status`. |
| POST | `/api/v1/admin/student-roster/import` | Process eligible `LLCC/DDDDD/YY` student records as `{ students: [{ studentNumber, fullName, email }] }`; administrators only. |
| GET | `/api/v1/admin/departments` | List departments. |
| POST | `/api/v1/admin/departments` | Create a department with its two-letter student-number initials. |
| PATCH | `/api/v1/admin/departments/:departmentId/designated-cod` | Assign or replace the department's single active COD. |
| GET | `/api/v1/admin/reports` | View system-wide report summaries within permissions. |
| GET | `/api/v1/admin/audit-logs` | View permitted audit records. |
| PATCH | `/api/v1/admin/settings` | Update permitted system settings. |

Administrator account management is restricted to authenticated users with the `administrator` role. Admin-created accounts are immediately approved and email-verified. `POST /api/v1/admin/users` can create administrator accounts with `adminNumber` in `admin/DD/YYYY` format or COD accounts with a required `departmentId` and staff number. The system allows at most two administrator accounts, including inactive accounts; account creation and role promotion enforce the limit transactionally. A department can have only one designated COD. The administrator may create and designate a COD directly or promote an active, approved lecturer in a selected department; the designation switch removes the previous COD role when that account is not designated in another department. The year in an administrator number cannot be later than the current year. Regular lecturer and student accounts are created through their registration workflows. The admin interface assigns one active COD to each department using `PATCH /api/v1/admin/departments/:departmentId/designated-cod` with `{ "codUserId": "..." }`; assignment adds membership before designation. `PATCH /api/v1/admin/users/:id/approval` accepts `{ "status": "APPROVED" | "REJECTED" }` and requires the pending lecturer to have completed department registration. COD decisions use the `/api/v1/cod/lecturer-approvals` endpoints and are restricted to the designated department COD. Approval activates the lecturer; staff sign-in does not require email verification. Pending staff remain inactive. Rejecting permanently deletes the pending applicant's account, staff profile, login identifier, department membership, and security tokens in the same transaction; an audit event records the decision without retaining the applicant's registration details.

The admin dashboard's **Roster import** screen accepts CSV files only (up to 1 MiB and 1,000 data rows), validates the required `studentNumber`, `fullName`, and `email` columns, and presents an editable preview before submission. It sends only the selected valid rows to the existing JSON endpoint; no uploaded file is stored. The endpoint accepts `{ "students": [{ "studentNumber": "LLCC/DDDDD/YY", "fullName": "...", "email": "..." }] }`, with 1–1,000 records. Each registration number must map to an existing department and course. Duplicate rows, existing roster entries, existing student accounts, and email conflicts are reported as row outcomes; existing student or roster information is never overwritten. The response includes aggregate `imported`, `skipped`, and `failed` counts and `results` entries containing only the zero-based submitted-row `index`, `status` (`IMPORTED`, `SKIPPED`, or `FAILED`), and a safe message. Each processed row is audited with the actor, timestamp, outcome and a non-identifying record index/reason code; student names, registration numbers, email addresses and passwords are excluded from audit metadata and downloadable error reports. Students can be filtered by department initials. Administrators may update a student's registration number with `PATCH /api/v1/admin/users/:id`; the change is validated against an existing course and transactionally updates the profile, login identifier, and eligibility roster entry. User updates may also change email, password, display name, active status, and roles. An administrator email change is immediately marked verified without sending a verification link and invalidates outstanding email verification links. Accounts are deactivated rather than deleted, and the last active administrator cannot be deactivated or lose the administrator role. User mutations create actor-attributed audit events transactionally. User listings support paginated `page`, `limit`, `search`, `role`, `approvalStatus`, and `isActive` filters and return operational account/profile data without password hashes.

`GET /api/v1/admin/users/:id` returns one account's roles, profile identifiers, department memberships, designated-COD membership indicators, and operational responsibility counts. It excludes password hashes, report content, comments, evidence, and official marks.

Phase 2 academic structure endpoints are also restricted to administrators:

| Method | Path | Purpose |
|---|---|---|
| GET, POST, PATCH | `/api/v1/admin/departments` and `/api/v1/admin/departments/:id` | Manage departments, unique department codes, and two-uppercase-letter student-number initials. |
| GET, POST | `/api/v1/admin/courses` | Create/list department courses using a unique two-digit identifier within each department. |
| GET, POST, PATCH | `/api/v1/admin/course-units` and `/api/v1/admin/course-units/:id` | Create course units under an administrator-created course; attach legacy unclassified units to a course. |
| GET, POST, PATCH | `/api/v1/admin/academic-periods` and `/api/v1/admin/academic-periods/:id` | List and maintain legacy academic periods. Legacy `startsAt` dates determine the academic year in `Africa/Nairobi`; both enrollment-window dates are required together to open student requests. |
| PUT | `/api/v1/admin/academic-years/:academicYear/schedule` | Create or update one semester at a time for the current Nairobi academic year. The server rejects a later semester until the previous semester's configured end date has passed. Defaults are Sep 1–Dec 20 and Jan 5–Apr 30. Optional semester 3 requires selected course IDs, may extend beyond April 30 within the academic year, and is likewise available only after semester 2 ends. Student enrollment requests for semester 3 are restricted to those selected courses. |
| GET, DELETE | `/api/v1/admin/enrolments` and `/api/v1/admin/enrolments/:id` | Review or remove student-unit-period enrolments. Lecturers create enrolments by approving student course-unit requests; administrators cannot directly enrol students. Protected historical references prevent deletion. |
| GET, DELETE | `/api/v1/admin/lecturer-mappings` and `/api/v1/admin/lecturer-mappings/:id` | Review lecturer-to-unit assignments and history. CODs create assignments for the current academic year. DELETE deactivates an active mapping and records its end time; it does not delete assignment history. |
| GET, POST, PATCH | `/api/v1/admin/classrooms` and `/api/v1/admin/classrooms/:id` | Manage attendance classrooms and active status. |
| GET, POST, PATCH | `/api/v1/admin/assessments` and `/api/v1/admin/assessments/:id` | Manage unit assessments. |
| GET, POST, PATCH | `/api/v1/admin/assessment-types` and `/api/v1/admin/assessment-types/:id` | Manage the global assessment-type catalogue. |

Academic structure mutations validate related records, preserve protected history, and create actor-attributed audit events transactionally. Department creation requires a unique two-uppercase-letter `initials` value; department codes are optional but unique when provided. Administrators can update the department name, code, and initials; setting `code` to `null` clears it. A course belongs to one department and has a two-digit code unique within that department. Course units retain their department relation and are associated with one course; existing units stay unassigned until an administrator classifies them. Administrators create courses and units. Only designated CODs can assign course units already associated with a course to lecturers in their department for the current academic year. Semester schedules store their academic year explicitly so a semester 3 period remains associated with the selected year even after April 30. An assignment replacement deactivates the prior mapping and stores its end time; a partial unique database index enforces one active mapping per course unit/year. Administrators may deactivate assignments through the existing DELETE endpoint; historical rows are retained. Assessment creation records the administrator as the creating user. These endpoints do not alter official marks or report workflow decisions.

Student enrollment requests require an active user with the `student` role behind the selected student profile. Approving an in-scope request creates the enrollment; administrators can review existing enrollments but cannot create them directly. Lecturer-mapping creation requires an active user with the `lecturer` role behind the selected lecturer profile. This prevents deactivated or role-inconsistent profiles from receiving new academic relationships. Both COD and administrator mapping creation use the current academic year, calculated with a September-to-August boundary; a later academic year can receive a new assignment independently.

Administrators cannot deactivate a designated COD or remove that user's `cod` role before changing the department designation. Administrators also cannot deactivate a lecturer or remove the `lecturer` role while that lecturer has unit mappings, assigned reports, or attendance sessions that require reassignment or resolution.

Department membership governance is available through:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/departments/:departmentId/members` | List department members with optional role filtering. |
| POST | `/api/v1/admin/departments/:departmentId/members` | Add an active lecturer, COD, or administrator account to a department. |
| DELETE | `/api/v1/admin/departments/:departmentId/members/:userId` | Remove a department membership. |

The current designated COD cannot be removed from a department until the designation is changed. Designated-COD updates and public-holiday maintenance continue to use the existing Feature 5 services and transactional audit behavior; they are not duplicated in the administrator module.

Phase 3 operational endpoints are restricted to administrators:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/settings` | List stored operational settings. |
| PATCH | `/api/v1/admin/settings/:key` | Update an explicitly allowlisted operational setting. |
| GET | `/api/v1/admin/reports` | View paginated system-wide report summaries and status aggregates. |
| GET | `/api/v1/admin/audit-logs` | View read-only, paginated audit records. |

The settings allowlist contains `notification_batch_size`, `notification_poll_interval_ms`, `max_page_size`, `attendance_minimum_percentage` (default `80`), `appeal_window_calendar_days` (default `14`), `overdue_notifications_enabled` (default `true`), and `notification_retry_limit` (default `5`). Lecturer, COD, and special-case review deadline settings remain excluded until separately approved. Existing deadline snapshots are never recalculated when settings change. Report summaries omit report descriptions, comments, evidence, and official marks; audit queries support action, entity type, actor, and date filters.

Controlled CSV exports are available to administrators:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/admin/reports/export` | Export operational report-summary columns as CSV. |
| GET | `/api/v1/admin/audit-logs/export` | Export filtered audit records as CSV. |

Both exports accept the relevant report or audit filters and a `maxRows` value from `1` to `5000`, defaulting to `1000`. Report exports exclude descriptions, comments, evidence, and official marks. Export requests are transactionally recorded as audit events; an audit export event appears in later audit exports, not the snapshot that initiated it.

The administrator dashboard is available at `GET /api/v1/admin/dashboard`. It returns read-only aggregate counts for active and total users, active students and lecturers, departments, course units, academic periods, enrolments, lecturer mappings, active classrooms, assessments, and report counts by status. It does not expose individual student records, report descriptions, comments, evidence, or marks.

Approved administrator maintenance actions are:

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/v1/admin/reports/:reportId/reopen` | Reopen a rejected or withdrawn report to `PENDING` with a required reason. |
| POST | `/api/v1/admin/reports/:reportId/reassign` | Reassign an unresolved report to an active lecturer mapped to its course unit. |

Both actions reject reports with unresolved appeals or special cases, preserve status/assignment history, and create audit events without sending notifications. Reopening clears the current lecturer assignment so the report can be assigned afresh.

Attendance, CAT, examination-attendance, special-case and export endpoints are documented in their module sections above. Attendance corrections through Admin apply only to session attendance records; the current correction schema does not support assessment attendance or attempts.

## 5. Authentication and authorisation

- Protected routes must require a valid authenticated identity.
- Role permissions must be checked on the backend.
- Check record ownership and organisational scope, not just the user's role.
- A student must not access another student's report by changing an ID.
- A lecturer must not access reports outside their authorised assignment/scope.
- COD / Academic Officer access must be limited to the agreed department or academic scope.
- Administrative permissions must not be interpreted as permission to change official marks.
- Return an appropriate unauthorised or forbidden response without leaking private record details.

The current token strategy is the implementation baseline described above. Role names remain database records rather than a Prisma enum; the initial seed uses `student`, `lecturer`, `cod`, and `administrator`.

## 6. Response format

Successful response example:

```json
{
  "success": true,
  "message": "Report submitted successfully",
  "data": {
    "id": "resource-uuid"
  }
}
```

Error response example:

```json
{
  "success": false,
  "message": "Report not found"
}
```

The team should agree whether validation details, pagination metadata and error codes will be represented in additional standard fields. Keep the response structure consistent across modules.

## 7. Status codes

Use status codes consistently:

- `200 OK` — successful read or update.
- `201 Created` — resource created.
- `204 No Content` — successful operation with no response body, if used consistently.
- `400 Bad Request` — malformed request or invalid action.
- `401 Unauthorized` — missing or invalid authentication.
- `403 Forbidden` — authenticated user lacks permission.
- `404 Not Found` — resource not found or intentionally not disclosed.
- `409 Conflict` — duplicate or conflicting state.
- `422 Unprocessable Entity` — syntactically valid request that fails business validation, if adopted by the team.
- `500 Internal Server Error` — unexpected server failure.

## 8. Validation and errors

- Validate path parameters, query parameters and request bodies.
- Request-body validation uses Zod at the route boundary.
- Reject unknown or disallowed fields where appropriate.
- Do not trust role, student ID, lecturer ID or department scope supplied by the client; derive identity and permissions from the authenticated user and database relationships.
- Return useful messages without exposing stack traces, SQL details, secrets or internal implementation information.
- Log technical details safely on the server.

## 9. List endpoints

For list endpoints, agree on pagination before returning potentially large collections. A proposed convention is `page` and `limit`, with a documented maximum limit. Agree on filtering and sorting parameters per endpoint.

## 10. Contract change process

Before changing a route, payload or response:

1. Tell affected module owners.
2. Update this document or the API issue.
3. Identify frontend and backend consumers.
4. Keep changes backward-compatible where practical.
5. Include example requests/responses and tests in the PR.

## 11. Shared API bootstrap

- `GET /health` is a liveness check. It returns `{ "success": true, "data": { "status": "ok" } }` and does not query the database.
- `GET /health/ready` checks PostgreSQL with a read-only `SELECT 1`. It returns HTTP `200` with database status `connected` when ready, or HTTP `503` with status `unavailable` if the database cannot be reached. Error details and connection information are not exposed.
- Unknown routes return a consistent JSON error response.
- `backend/src/app.js` owns middleware and route mounting; `backend/src/server.js` owns process startup and shutdown.
- Errors use `{ "success": false, "message": "..." }`, with validation details only for client input errors. Internal exceptions are logged server-side and are not returned to clients.
- Application logs are structured JSON written to stdout/stderr. HTTP request completion logs include request ID, method, route, status, and duration; request bodies, query strings, and credentials are not logged. Set `LOG_LEVEL` to `debug`, `info`, `warn`, or `error` (default `info`).
- Startup and shutdown events, initial database connection success/failure, readiness failures, and unexpected server errors are logged. A database outage does not stop the API process; readiness remains `503` while liveness can remain `200`.

## Feature 5: missing-mark workflow

All paths below use `/api/v1`; protected paths require the listed role and authenticate through the existing middleware.

| Method and path | Role | Behaviour |
|---|---|---|
| `GET /student/appeals`, `GET /student/appeals/:appealId` | Student | List/view only the authenticated student's appeals and final reasons. |
| `POST /student/reports/:reportId/appeals` | Student | Submit one appeal for an owned `REJECTED` report within the configured appeal window. JSON body: `{reason, comments?}`; multipart requests may include up to three `evidence` files. |
| `GET /student/special-case-options` | Student | List eligible registered course-unit periods, past assessments, and active categories; previously submitted assessments are omitted. |
| `POST /student/special-cases` | Student | Submit a standalone case without a missing-mark report. Multipart body includes `academicPeriodId`, `courseUnitId`, `assessmentId`, `categoryId`, `description`, and at least one `evidence` file. |
| `POST /student/reports/:reportId/special-cases` | Student | Submit a case for an owned report in `PENDING`, `ESCALATED`, or `REJECTED`. JSON body: `{categoryId, description}`; multipart requests may include up to three `evidence` files. |
| `GET /student/special-cases`, `GET /student/special-cases/:caseId` | Student | List and view cases submitted by the authenticated student, including decisions and safe evidence metadata. |
| `POST /student/special-cases/:caseId/acknowledge-schedule` | Student | Acknowledge the current scheduled assessment; acknowledgement is recorded separately from attendance. |
| `GET /lecturer/assessment-types` | Lecturer | List active decision assessment types. |
| `POST /lecturer/reports/:reportId/start` | Lecturer | Start work on the currently assigned pending report once. |
| `POST /lecturer/reports/:reportId/decision` | Lecturer | Final decision requires `decision`, `reason`, and active `assessmentTypeId`; `assessmentTypeOtherDescription` is required only for `OTHER`. |
| `POST /lecturer/reports/:reportId/special-cases` | Lecturer | Submit a case for a currently assigned eligible report. JSON body: `{categoryId, description}`; multipart requests may include up to three `evidence` files. |
| `GET /lecturer/special-cases`, `GET /lecturer/special-cases/:caseId` | Lecturer | List submitted cases and view own/currently assigned report cases. Safe evidence metadata is visible to the submitter or current assignee. |
| `POST /lecturer/special-cases/:caseId/recommendation` | Lecturer | Submit `RECOMMEND_APPROVAL` or `RECOMMEND_REJECTION` with a required reason for an assigned standalone case. This is not a final decision. |
| `POST /lecturer/special-cases/:caseId/schedule` | Lecturer | Schedule a COD-approved standalone case before its configured departmental deadline. Body: `startsAt`, `endsAt`, and physical `venue`. |
| `POST /lecturer/special-cases/:caseId/reschedule` | Lecturer | Preserve the prior schedule and create a revised schedule with a required reason; the revised schedule requires fresh student acknowledgement. |
| `POST /lecturer/special-cases/:caseId/attendance` | Lecturer | Explicitly record `ATTENDED` or `DID_NOT_ATTEND` after the scheduled end time; attendance does not change marks. |
| `POST /lecturer/special-cases/:caseId/cancel` | Lecturer | Cancel an approved standalone case with a required reason. |
| `GET /cod/appeals`, `GET /cod/appeals/:appealId` | COD | List and view appeals for departments where the caller is the designated COD. Optional list query: `page`, `limit`, `status`. |
| `POST /cod/appeals/:appealId/decision` | COD | Decide once. Body: `{decision: "APPROVE"|"REJECT", reason}`. Approval returns the report to `PENDING`. |
| `GET /cod/special-cases`, `GET /cod/special-cases/:caseId` | COD | List and view cases only for designated departments. Optional list query: `page`, `limit`, `status`. |
| `POST /cod/special-cases/:caseId/decision` | COD | Make a final decision with `{decision: "APPROVE"|"REJECT", reason}`. Standalone approval requires a scheduling configuration and does not change a missing-mark report. |
| `GET /cod/special-case-scheduling-config` | COD | List department-scoped scheduling periods for departments where the caller is designated COD. |
| `PUT /cod/special-case-scheduling-config/:departmentId` | COD | Set `schedulingDays` (integer, 1-90) for an authorized department; each change is audited. |
| `GET /cod/special-case-categories` | COD | List categories for category management. Caller must be designated COD. |
| `POST /cod/special-case-categories`, `PATCH /cod/special-case-categories/:id` | COD | Create/update categories using `code`, `name`, optional `description`, and update-only `isActive`. |
| `GET /cod/appeals/overdue`, `GET /cod/special-cases/overdue` | COD | Paginated unresolved overdue appeal and special-case work for the caller's designated departments. |
| `GET /public-holidays?from=YYYY-MM-DD&to=YYYY-MM-DD` | Public | Read the holiday calendar. |
| `POST /admin/public-holidays`, `PATCH /admin/public-holidays/:id`, `DELETE /admin/public-holidays/:id` | Administrator | Maintain holidays. Create/update body: `{date, name, source?, description?}`. Existing deadlines are not recalculated. |
| `PATCH /admin/departments/:departmentId/designated-cod` | Administrator | Assign a department's COD. Body: `{codUserId}`; target must be active, have the COD role, and be a member of that department. |

Evidence uploads use multipart/form-data with a repeated `evidence` field. Each submission may include at most three files, each no larger than 5 MiB, with PDF, JPG/JPEG, PNG, or DOCX content. The server checks extension, declared MIME type, and file signature/content; it stores bytes under random names in the private `backend/uploads/evidence/` directory, outside static serving. The directory is created on demand and ignored by Git.

Standalone special cases have no application submission deadline and use the status sequence `PENDING_LECTURER_REVIEW` → `PENDING_COD_REVIEW` → `PENDING_SCHEDULING` → `SCHEDULED` → `COMPLETED` or `DID_NOT_ATTEND`, with rejection and cancellation terminal outcomes. A lecturer recommendation is required before a designated COD may decide. Approval requires a configured department scheduling period; the deadline is calculated from the COD decision timestamp. Rescheduling retains the prior schedule and resets acknowledgement on the new schedule. Non-attendance is recorded explicitly and routed for departmental follow-up. No special-case operation creates or updates marks.

`GET /api/v1/evidence/:evidenceId` returns a `private, no-store` attachment after checking the parent record. Students may access their own report/appeal or submitted special-case evidence; lecturers may access assigned report evidence and their own/currently assigned special-case evidence, but not appeal evidence; CODs may access evidence only for their designated departments. Administrator role alone does not grant evidence access, consistent with the existing admin API, which provides summaries rather than report-detail access. The endpoint does not expose a path or storage key. Successful upload and download actions create `EVIDENCE_UPLOADED` and `EVIDENCE_DOWNLOADED` audit events.
