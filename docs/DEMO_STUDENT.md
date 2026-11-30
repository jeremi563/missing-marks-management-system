# MMMS demonstration student

The demo-student utility provisions one synthetic student and dedicated department, course, and course unit into a separately designated demo/staging/test database. It does not change attendance eligibility, GPS checks, or production records. Do not point it at production or a shared database that serves real academic activity.

The reserved identity is `MMMS DEMO STUDENT`, registration number `MD37/99999/26`, email `mmms-demo-student@example.test`, and course unit `MMMS-DEMO-SOEN370`. It uses the existing student roster sign-in flow and must be assigned to an already active, approved lecturer in the isolated environment. The initial student password is supplied through an environment variable and is never printed.

## Provision

From `backend/`, configure the runtime database URL (`DATABASE_POOL_URL` takes precedence over `DATABASE_URL`) plus:

```text
MMMS_DEMO_ENV=staging
MMMS_DEMO_DATABASE_NAME=<exact database name containing demo, staging, or test>
MMMS_DEMO_TARGET_CONFIRMATION=<exact host/database, including port when present>
MMMS_DEMO_LECTURER_STAFF_NUMBER=<existing active lecturer's staff number>
MMMS_DEMO_STUDENT_PASSWORD=<strong password meeting the account policy>
```

Verify the host and database name independently before running:

```sh
npm run demo:student:provision
```

The guard requires all three environment confirmations to match the URL and refuses production or unmarked database names. The database must be a dedicated demonstration environment; naming the database alone does not make a shared environment safe.

Provisioning uses a dedicated synthetic course-unit namespace, a current-year enrollment, five completed class sessions with five `PRESENT` records, and completed CAT and EXAM sessions with `PRESENT` records. These records have `locationVerified=false`; they are not evidence of GPS verification. It reuses the configured attendance eligibility and report-submission logic without a bypass. Attendance sessions are assigned to the specified existing lecturer so a submitted report follows the normal assignment workflow.

The student signs in using the reserved registration number and the configured demo password. In the student dashboard, select `MMMS-DEMO-SOEN370` and the current academic year, then create and submit a missing-marks report. Confirm the submitted report status and lecturer assignment in that isolated environment. The seed itself does not create a report or claim that a browser workflow was exercised.

## Idempotency and removal

Repeated provisioning verifies the reserved identity and a manifest of IDs before reusing records. Conflicting pre-existing accounts, structures, enrollments, or sessions cause a refusal rather than being adopted or overwritten.

To remove the demo data, use the same verified environment variables and run:

```sh
npm run demo:student:remove
```

Cleanup is scoped to the provisioner manifest and exact reserved identity. It refuses to delete if the demo course unit has other student enrollments, if attendance records are outside the manifest, or if reports have related decisions, evidence, marks, or other dependent records requiring review. No database reset or broad deletion is used. If cleanup refuses, review the indicated dependencies manually rather than widening its scope.

No schema migration is required. Do not provision into production.
