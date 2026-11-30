# Missing Marks Management System (MMMS) Deployment Guide

This guide describes a production deployment of the repository's existing application. It documents the current configuration; it does not deploy services or provide production credentials. Replace angle-bracketed placeholders only with values obtained from your own provider accounts.

> **Production safety:** Do not run a production database migration until the target Neon project/database has been verified, an authorized operator has confirmed backups or point-in-time recovery (PITR), and the change has an approved window. `prisma migrate deploy` changes the production database.

## 1. Introduction

This guide takes an operator from a checked-out copy of the `main` branch through the setup and verification of the database, API, and frontend. It covers the actual application configuration and its production checks. GitHub Actions runs CI and CodeQL checks; it does not deploy the application. Render and Vercel deployments are configured in their respective dashboards.

| Component | Platform | Repository configuration |
|---|---|---|
| Frontend | Vercel | `frontend/`; Vite build outputs `dist/`; `frontend/vercel.json` provides the SPA rewrite |
| Backend API | Render | `backend/`; `render.yaml` defines a Node web service |
| PostgreSQL database | Neon | Prisma schema at `backend/prisma/schema.prisma`; 34 committed migration directories |
| ORM and migrations | Prisma | Version `^7.10.1`; CLI configuration at `backend/prisma.config.ts` |
| Source control | GitHub | `jeremi563/missing-marks-management-system`; production branch `main` |
| CI/CD checks | GitHub Actions | `.github/workflows/application-ci.yml` and `.github/workflows/codeql.yml` |

```text
Users
  |
  v
Vercel (Frontend)
  |
  | HTTPS API requests
  v
Render (Backend)
  |
  | Prisma
  v
Neon (PostgreSQL)
```

### Prerequisites

- GitHub access to the repository and permission to configure or inspect the production branch.
- Neon, Render, and Vercel accounts with authorization to create and manage the production resources.
- A production release approver and a database operator authorized to approve migrations and recovery actions.
- An Ubuntu/Linux workstation with Git, Node.js, npm, and a web browser. The repository CI uses Node.js 22. Use Node.js 22 locally to match CI.
- The production frontend and API hostnames, a Neon region suitable for the application and API regions, SMTP credentials if email delivery is required, and an approved backup/recovery arrangement. These values are not in the repository and must be obtained or decided by the operator.

Use synthetic accounts and records for staging and smoke tests. Do not use real student records as test data.

## 2. Prepare the local repository

The commands below assume the repository is already at `~/Desktop/missing-marks-management-system`. If it is not checked out, clone it first from the GitHub repository, then change into the directory. Do not proceed with branch changes if you have uncommitted work you need to preserve.

1. **[LOCAL TERMINAL] Open the project directory.**

   ```bash
   cd ~/Desktop/missing-marks-management-system
   ```

   `cd` changes the terminal's current directory. If your clone is elsewhere, use its actual path.

2. **[LOCAL TERMINAL] Inspect the branch and working tree.**

   ```bash
   git status --short --branch
   git branch --show-current
   ```

   These display local changes, the current branch, and its tracking state. If the working tree has changes, stop and review them before switching branches; do not discard them.

3. **[LOCAL TERMINAL] Fetch remote branch updates.**

   ```bash
   git fetch origin
   ```

   This updates remote-tracking references without changing local files.

4. **[LOCAL TERMINAL] Switch to the production branch and fast-forward it.**

   ```bash
   git switch main
   git pull --ff-only origin main
   ```

   `git switch` selects the local `main` branch. `git pull --ff-only` updates it only if Git can fast-forward; it will stop rather than create a merge commit if the histories have diverged.

5. **[LOCAL TERMINAL] Confirm the branch, clean tree, and deployment files.**

   ```bash
   git status --short --branch
   git branch --show-current
   test -f render.yaml
   test -f frontend/vercel.json
   test -f backend/prisma.config.ts
   test -f backend/prisma/schema.prisma
   ```

   Confirm that the branch is `main`, the tree is clean, and each `test -f` command exits successfully. The Vercel configuration is inside `frontend/`, not at the repository root.

## 3. Create the Neon PostgreSQL database

### Create the project and production database

1. **[NEON DASHBOARD]** Create or sign in to the team's Neon account. Enable appropriate account security and restrict project membership to authorized operators.
2. **[NEON DASHBOARD]** Create a Neon project for MMMS. Select a region close to the Render service region and consistent with your organization's residency requirements. The repository does not establish a region; confirm it with the infrastructure owner before creation.
3. **[NEON DASHBOARD]** Create or identify the production database in that project. Keep staging and production isolated; never point staging services at production.
4. **[NEON DASHBOARD]** Open the project's connection details. Select the pooled connection option and copy the pooled connection string for application runtime. Then select the direct connection option and copy the direct connection string for Prisma migration operations.
5. Store both URLs in an approved password manager or secret manager. They contain credentials. Do not put either URL in source control, a Vercel variable, a frontend build variable, screenshots, issue comments, or application logs.
6. Confirm the Neon project/database name and environment before giving a connection URL to a migration process. If the console offers multiple branches or databases, confirm which one is production before continuing.
7. **[NEON DASHBOARD]** Review the provider's backup/PITR retention and restore procedures. Confirm that recovery is available and who is authorized to restore before the first production migration.

### Which connection string to use

The repository's Prisma 7 configuration in `backend/prisma.config.ts` selects `DIRECT_DATABASE_URL` first, falling back to `DATABASE_URL`. The runtime adapter in `backend/src/config/database.js` selects `DATABASE_POOL_URL` first, falling back to `DATABASE_URL`.

| Use | Variable | Neon URL |
|---|---|---|
| Backend application runtime | `DATABASE_POOL_URL` (preferred) | Pooled URL |
| Runtime fallback | `DATABASE_URL` | Also set to the pooled URL to keep runtime and Prisma CLI behavior unambiguous |
| Prisma migration CLI | `DIRECT_DATABASE_URL` | Direct, non-pooled URL |

When running a migration from an authorized workstation, make sure `DIRECT_DATABASE_URL` is set for that shell invocation. When deploying from Render or another approved operator environment, configure the same variable in that environment. Do not expose it to Vercel.

**[NEON DASHBOARD / RENDER DASHBOARD]** Store the URLs as secret environment variables; never paste credentials into this guide. A typical Neon URL has a PostgreSQL scheme and provider-specific host, database, user, password, and TLS parameters. Use the exact URLs issued by Neon rather than constructing or editing them by hand.

## 4. Configure and deploy the backend on Render

### Create the service

1. **[RENDER DASHBOARD]** Create or sign in to the team's Render account and connect GitHub with access to `jeremi563/missing-marks-management-system`.
2. Select the MMMS repository and create a web service, or use Render's Blueprint flow to apply the repository's `render.yaml`.
3. Select `main` as the production branch. Confirm the service root directory is `backend`.
4. Verify the service settings against the repository configuration:

   | Setting | Repository value |
   |---|---|
   | Runtime | Node |
   | Root directory | `backend` |
   | Build command | `npm ci && npm run build` |
   | Start command | `npm start` |
   | Health-check path | `/health` |

   The build runs `npm run db:generate`, which runs Prisma Client generation. The start script runs `node src/server.js`. Render supplies the service `PORT`; do not set a fixed port in the dashboard.

5. If using a Blueprint, review every proposed service and environment variable before applying it. `render.yaml` defines a web service named `mmms-api`, sets `NODE_ENV`, `TRUST_PROXY=1`, and `COOKIE_SAME_SITE=none`, requests a generated `JWT_SECRET`, and declares the other service values as dashboard-supplied (`sync: false`). It does **not** declare a migration release command. Do not assume migrations are run automatically by the Blueprint.
6. Review Render's automatic-deploy setting; `render.yaml` does not specify it. Confirm the current dashboard behavior and ensure the production backend is not released against an unmigrated database. Arrange a controlled deployment after the migration procedure in Section 5.
7. **[RENDER DASHBOARD]** Add the variables in the table below under the service's environment settings. Use the environment-specific production values from Neon and the owner of the production domains. Avoid echoing secrets into terminal output or logs.
8. **[RENDER DASHBOARD]** Defer the initial production deployment until Section 5's approved migration procedure is complete. Then deploy the service, watch deployment/build logs and running service logs, and confirm the build and startup complete without configuration or database errors.
9. **[LOCAL TERMINAL or browser]** After deployment, verify the health endpoint at the Render service URL as described in Section 8. A 200 response from `/health` confirms process liveness only; `/health/ready` also checks the database.

### Backend environment variables

The table includes every variable in `backend/.env.example` and the backend source's runtime, seed, and bootstrap configuration. “Required” distinguishes application-required settings from optional settings; a conditionally required variable is labeled accordingly. Configure operational production values in Render, not in the repository or a frontend bundle.

| Variable | Purpose | Required? | Value source | Secret? | Configure in |
|---|---|---|---|---|---|
| `NODE_ENV` | Selects the application environment; production mode enables secure cookies and startup DB connection handling. | Required for production | Literal `production` as in `render.yaml` | No | Render |
| `PORT` | Listening port; the server listens on `0.0.0.0`. Render supplies this. | Platform-provided; do not hardcode | Render runtime | No | Render platform |
| `LOG_LEVEL` | Controls logger verbosity; defaults to `info`. | Optional | Operator's logging policy; accepted values are `debug`, `info`, `warn`, `error` | No | Render |
| `DATABASE_URL` | Required Prisma/runtime fallback URL. Set it to the pooled URL alongside `DATABASE_POOL_URL`. | Required | Neon pooled connection details | **Yes** | Render; authorized migration shell as fallback only |
| `DATABASE_POOL_URL` | Preferred runtime URL for the Prisma PostgreSQL adapter. | Optional in code; recommended in production | Neon pooled connection details | **Yes** | Render |
| `DIRECT_DATABASE_URL` | Direct URL selected by Prisma CLI before `DATABASE_URL`, for migrations. | Required for production migrations | Neon direct connection details | **Yes** | Render if using an approved Render migration shell; otherwise the authorized migration environment |
| `JWT_SECRET` | Signs and verifies authentication tokens; must be at least 32 characters. | Required | Generate a unique, high-entropy secret; Render Blueprint can generate a value | **Yes** | Render |
| `APP_BASE_URL` | Frontend base URL used when constructing email verification and password-reset links. | Required if email is enabled; recommended otherwise | Exact deployed frontend origin | No | Render |
| `CORS_ORIGINS` | Comma-separated exact browser origins allowed by the API. | Required for browser API access | Production Vercel origin(s), without paths or trailing slash | No | Render |
| `TRUST_PROXY` | Express trusted-proxy hop count. The Blueprint sets `1`. | Set to the deployment's verified proxy configuration | Blueprint value or confirmed Render topology | No | Render |
| `COOKIE_SAME_SITE` | Cookie SameSite policy. Cross-site Vercel-to-Render cookies require `none`; production cookies are secure. | Required for cross-site production login | `none` for Vercel/Render on separate sites; supported values are `strict`, `lax`, `none` | No | Render |
| `SMTP_HOST` | SMTP server hostname for verification/recovery email delivery. | Optional; required to enable email | Approved mail provider | No | Render |
| `SMTP_PORT` | SMTP server port; defaults to `587`. | Optional; used if SMTP is enabled | Mail provider | No | Render |
| `SMTP_SECURE` | Whether SMTP transport uses a secure connection; accepts `true` or `false`. | Optional; used if SMTP is enabled | Mail provider's connection instructions | No | Render |
| `SMTP_USER` | Optional SMTP authentication username. | Optional; required only by providers that authenticate | Mail provider | Treat as sensitive | Render |
| `SMTP_PASSWORD` | SMTP authentication password; required if `SMTP_USER` is set. | Conditional | Mail provider | **Yes** | Render |
| `SMTP_FROM` | Sender email address used for outgoing messages. | Required if email is enabled | Approved sender address | No | Render |
| `DEMO_SEED_PASSWORD` | Password for synthetic demo users created by the Prisma seed script. | Never set for production deployment | A non-production-only value for isolated development, if seeding is intentionally used | **Yes** | Local development only; never production |
| `BOOTSTRAP_ADMIN_NUMBER` | Initial administrator login number for the one-time bootstrap script. | Only for authorized initial account creation | Authorized administrator identifier | No; sensitive identifier | Temporarily in the approved bootstrap environment |
| `BOOTSTRAP_ADMIN_EMAIL` | Email for the one-time initial administrator account. | Only for authorized initial account creation | Approved administrator address | Personal data | Temporarily in the approved bootstrap environment |
| `BOOTSTRAP_ADMIN_PASSWORD` | Password for the one-time initial administrator account. | Only for authorized initial account creation | A unique password meeting the project's password policy | **Yes** | Temporarily in the approved bootstrap environment |
| `BOOTSTRAP_ADMIN_NAME` | Optional display name for the initial administrator. | Optional | Approved display name | Personal data | Temporarily in the approved bootstrap environment |

Do not configure `DEMO_SEED_PASSWORD` or run the demo seed in production. The one-time administrator bootstrap is separate from deployment and must be authorized; it creates an account in the database. After a successful, authorized bootstrap, remove its temporary variables from the environment. Do not put administrator credentials in this document.

The backend validates `DATABASE_URL` and `JWT_SECRET` at startup. Empty/invalid settings can prevent service startup. Email delivery is disabled unless the required SMTP settings are supplied; if SMTP authentication is used, provide both `SMTP_USER` and `SMTP_PASSWORD`.

## 5. Database migrations

### Safe production procedure

The committed Prisma history contains 34 migration directories. The schema is PostgreSQL, and `backend/prisma.config.ts` points Prisma at `prisma/migrations`. Prisma CLI commands use `DIRECT_DATABASE_URL` when present; otherwise, they use `DATABASE_URL`. Runtime queries use the pooled URL.

1. **[PRODUCTION DATABASE CHANGE]** Obtain explicit change approval and confirm the exact Neon production project, branch, and database name. Verify Neon backup/PITR availability and recovery ownership before proceeding.
2. Prefer applying the same release to an isolated staging database first. Review the migration files in the release and test the application against the migrated staging database.
3. Schedule the production window. Pause or coordinate application releases so the backend is not deployed with a schema it cannot use. The current Render Blueprint does not define an automatic migration or release command.
4. In an authorized shell with the production direct URL available as `DIRECT_DATABASE_URL`, validate the Prisma schema and inspect migration status:

   ```bash
   npx prisma validate
   npx prisma migrate status
   ```

5. **[PRODUCTION DATABASE CHANGE]** After reviewing the output and receiving final approval, apply only the committed migrations:

   ```bash
   npx prisma migrate deploy
   ```

   This command modifies the target production database by applying pending migrations. Keep the direct URL set only for the authorized migration session.
6. Verify completion:

   ```bash
   npx prisma migrate status
   ```

   Confirm that Prisma reports no pending migrations. Then **[RENDER DASHBOARD]** deploy the backend service using the release coordinated in step 3. Verify `/health/ready` and backend behavior before opening traffic or continuing to frontend deployment. If the migration ran from a separate operator workstation, do not leave the direct URL stored in the Render web service environment.
7. Preserve the migration output and release reference without copying secrets or student data into logs or tickets.

`prisma migrate deploy` is used because it applies already-created migration files in order without creating a development migration. **Do not use `prisma migrate dev` in production**: it is intended for development schema changes and may prompt for or perform development-only actions. Do not use `prisma db push` as a substitute for the committed migration history. Do not manually delete, edit, or rewrite an already-applied migration; create and review a new forward migration through the project's normal development/release process.

If a migration fails, stop the release. Do not repeatedly rerun it blindly, edit `_prisma_migrations`, reset the database, or use a schema-push workaround. Save the sanitized error and migration status; have the database operator inspect the database and migration file, determine whether the migration partially applied, and select a reviewed forward fix or the preapproved recovery plan. Do not proceed with a backend deployment that requires the failed schema change.

## 6. Configure and deploy the frontend on Vercel

1. **[VERCEL DASHBOARD]** Create or sign in to the team's Vercel account and connect GitHub with access to the MMMS repository.
2. Import `jeremi563/missing-marks-management-system`.
3. Set the project root directory to `frontend`. The Vercel configuration file is `frontend/vercel.json`; it rewrites application routes to `/index.html` for the single-page application.
4. Select Vite as the framework preset and verify:

   | Setting | Value |
   |---|---|
   | Root directory | `frontend` |
   | Build command | `npm run build` |
   | Output directory | `dist` |
   | Production branch | `main` |

   The frontend package also defines `npm run lint`, `npm test`, and `npm run test:ui`; CI runs these checks. Do not replace the configured build with a command not defined in `frontend/package.json`.
5. Add the environment variable below for the Production environment. Use the deployed Render service's HTTPS origin and append `/api/v1`. Do not use `localhost`, and do not add a trailing slash after `/api/v1`.
6. Deploy from `main`. Review the Vercel build log and confirm the deployment is ready and uses the Production environment.
7. Open the production frontend URL and verify that the application shell loads. Section 8 covers browser/API verification.

| Variable | Purpose | Required? | Value source | Secret? | Configure in |
|---|---|---|---|---|---|
| `VITE_API_BASE_URL` | API base used by the Axios client; production should be `https://<render-service-host>/api/v1`. | Required for production API calls | Render service HTTPS URL | No; this is public frontend configuration | Vercel Production environment |
| `VITE_API_PROXY_TARGET` | Local Vite development proxy target. It is not used as a production API base. | Optional; development only | Local backend URL | No | Local development only; do not use as a Vercel production value |

Vite embeds `VITE_*` variables in browser assets. Never store database URLs, JWT secrets, SMTP credentials, or other secrets in Vercel frontend variables.

## 7. Configure CORS and connect the services

1. **[VERCEL DASHBOARD]** Obtain the exact production frontend origin, including `https://` and any custom hostname. Do not include a path or trailing slash.
2. **[RENDER DASHBOARD]** Set `CORS_ORIGINS` to the exact production frontend origin. The application splits this variable on commas and compares origins exactly. If multiple explicitly approved origins are needed, list each origin separated by a comma; do not use `*`.
3. Set `APP_BASE_URL` to the frontend origin. Email links are constructed relative to this value.
4. **[VERCEL DASHBOARD]** Set `VITE_API_BASE_URL` to the Render HTTPS origin plus `/api/v1`, for example `https://<render-service-host>/api/v1`. Replace the placeholder with the actual Render URL.
5. For browser authentication between separately hosted Vercel and Render origins, use `COOKIE_SAME_SITE=none`; production cookies are marked secure by the application. Keep HTTPS enabled on both services. The frontend Axios client sends credentialed requests.
6. Save the Render variables and redeploy/restart the service if Render requires it for new values to take effect. Save the Vercel variable and redeploy the frontend so its build contains the updated API base.
7. If using custom domains, update `CORS_ORIGINS`, `APP_BASE_URL`, and `VITE_API_BASE_URL` to the actual production domains, then redeploy both services. Keep only the exact, approved frontend origins in production.
8. Verify browser requests in Developer Tools. The API should receive requests at the Render host under `/api/v1`; approved-origin responses should include credentialed CORS headers. A disallowed origin is rejected by the backend.

Expected relationship:

```text
APP_BASE_URL = https://<production-frontend-origin>
CORS_ORIGINS = https://<production-frontend-origin>
VITE_API_BASE_URL = https://<render-service-origin>/api/v1
```

## 8. Final production verification

Complete this checklist in order with synthetic accounts and data. A successful health response alone does not establish that authentication, authorization, or academic workflows are correct.

1. **[VERCEL DASHBOARD / browser]** Confirm the production Vercel deployment is successful, the frontend loads, and HTTPS is active.
2. **[LOCAL TERMINAL]** Check backend process health and database readiness:

   ```bash
   curl -fsS https://<render-service-host>/health
   curl -fsS https://<render-service-host>/health/ready
   ```

   `/health` is liveness; `/health/ready` runs a database query and should report ready only when the database is reachable.
3. Confirm browser API requests use the production Render URL and not `localhost`; verify approved-origin CORS and credentialed authentication requests.
4. Sign in with an authorized synthetic account for each applicable role and verify that authentication works.
5. Verify each role can access only its authorized functionality; confirm unauthorized API and UI access is blocked.
6. With synthetic test accounts, verify that a student can submit a missing-marks report.
7. Verify that a lecturer can investigate the report.
8. Verify that a COD can review proposals only within the COD's department.
9. In a controlled synthetic test, verify that an approved correction updates the authoritative marks/results table.
10. Verify that rejected proposals retain their rejection reasons and that the audit history is preserved.
11. Check the browser console and network panel for critical errors, failed API calls, and cookie/CORS problems.
12. **[RENDER DASHBOARD]** Review current deployment and application logs for startup, database, and request errors.
13. **[VERCEL DASHBOARD]** Confirm the production deployment is ready and serving the expected frontend version.
14. Confirm HTTPS works for both the frontend and backend, and that production cookies use secure transport.

If a production workflow cannot safely be verified with synthetic data or an approved controlled record, stop and obtain the system owner's verification procedure instead of using real student records.

## 9. Common deployment problems and solutions

| Problem | Diagnose | Safe resolution |
|---|---|---|
| Render build failure | Inspect the failed deploy's build log. Confirm the service root is `backend` and compare the build command with `render.yaml`. | Correct the dashboard configuration to `npm ci && npm run build`. Check that the selected commit contains `backend/package-lock.json`; do not bypass the build or substitute a guessed command. |
| Render application startup failure | Inspect service logs for environment validation errors, missing modules, Prisma Client generation problems, or a failed database connection. | Confirm `npm start`, `NODE_ENV=production`, `DATABASE_URL`, and `JWT_SECRET`; verify `JWT_SECRET` is at least 32 characters and database values are valid. Redeploy after correcting variables. |
| Database connection errors | Check `/health/ready` and Render logs. Verify the Neon project/database, pooled URL, password, host, and runtime network access. | Set both `DATABASE_POOL_URL` and the runtime fallback `DATABASE_URL` to the correct Neon pooled URL. Keep `DIRECT_DATABASE_URL` direct and use it only for migration CLI work. Do not print URLs while diagnosing. |
| Prisma migration failure | Capture the sanitized error and run `npx prisma migrate status` against the same approved target. Confirm the target database and pending migration files. | Stop the release and involve the database operator. Determine whether anything partially applied. Use a reviewed forward migration or approved recovery plan; do not reset, manually edit migration history, use `db push`, or delete migration files. |
| Neon SSL error | Review the sanitized driver error and confirm you copied the connection string from the correct Neon connection option. | Use the exact Neon-issued URL, including its TLS parameters. Do not disable SSL verification as a workaround. |
| CORS error | In the browser Network panel, inspect the request `Origin`, preflight response, and Render logs. Compare the origin character-for-character with `CORS_ORIGINS`. | Set the exact HTTPS frontend origin, comma-separated only when more than one explicit origin is approved. Do not use wildcard origins; save and redeploy Render after changing the value. |
| Vercel build failure | Review the Vercel build log, project root, selected production branch, and package-lock location. | Set root to `frontend`, framework to Vite, build command to `npm run build`, and output directory to `dist`. Confirm the selected commit includes the frontend lockfile. |
| Frontend API requests point to localhost | Inspect the built site's Network requests and Production environment variables. | Set `VITE_API_BASE_URL` to the deployed Render HTTPS URL ending in `/api/v1`, then redeploy Vercel. `VITE_API_PROXY_TARGET` is for local development and is not the production API setting. |
| Vercel nested-route 404 | Open a nested route directly and inspect the deployed rewrite configuration. | Confirm the project root is `frontend` so `frontend/vercel.json` is included, and that it contains the repository's rewrite to `/index.html`. Redeploy after correcting the root/configuration. |
| Authentication/cookie issues | Inspect browser cookie warnings, request credentials, response CORS headers, `APP_BASE_URL`, and the exact frontend origin. | Use HTTPS, exact CORS allowlisting, `COOKIE_SAME_SITE=none` for cross-site production, and the correct `APP_BASE_URL`. Verify Vercel and Render variables and redeploy as needed. Never weaken cookie security to diagnose. |
| Missing or invalid environment variables | Read startup/build logs for the variable name and validation error; compare the Render configuration to Section 4. Do not log values. | Add or correct the variable in the correct platform environment. Ensure required settings have valid values and restart/redeploy. Do not put backend secrets in Vercel. |
| Deployment crash or repeated restart | Review Render's deploy and runtime logs, recent configuration changes, health-check result, and database readiness. | Stop promotion of the release. Restore the last known compatible application version using the platform's reviewed rollback procedure, or correct the configuration. If migrations have run, coordinate rollback with the database operator; application rollback does not reverse database migrations. |

## 10. Post-deployment maintenance

- **Render:** Review deploy and runtime logs after each release and during incidents. Monitor `/health` for liveness and `/health/ready` for database readiness. Set up any additional alerting through the team's approved operations process; this repository does not configure an external monitoring service.
- **Vercel:** Review deployment status and build logs for production and preview builds. Confirm that environment-variable changes are followed by a new build.
- **Neon:** Monitor database health, storage/compute usage, connection behavior, and provider notices. Periodically verify backup/PITR retention and perform recovery drills using the approved non-production process.
- **Dependencies:** Review dependency updates through the repository's normal pull-request process. Do not update production packages directly on a service.
- **[GITHUB DASHBOARD] GitHub Actions and security:** Confirm Application CI and CodeQL checks pass for changes to `main`. Application CI checks backend schema validation, client generation, migrations against disposable PostgreSQL, backend tests, frontend lint/tests/build, and dependency audits. It does not migrate or deploy production. Review the repository's Actions runs and Security alerts, and confirm branch protections meet the organization's release policy.
- **Security:** Review GitHub security alerts and access to GitHub, Render, Vercel, and Neon. Rotate credentials through the providers and update the corresponding secret settings if exposure is suspected; never commit replacement credentials.
- **Future application releases:** Review the PR and CI results, test on staging, confirm production environment values and backups, and schedule any database migration. Apply reviewed migrations explicitly before deploying code that depends on them, then verify readiness and workflows. A change that does not alter the schema still requires normal CI and deployment checks.
- **Failed application deployment:** Stop promotion, inspect platform logs, and use the platform's reviewed rollback to the last compatible release. Confirm service health and authentication after rollback.
- **Failed database migration:** Stop application promotion and preserve sanitized logs/status. Have the database operator assess the exact migration state and follow an approved forward-fix or recovery plan. Do not assume an application rollback reverses a database migration.

## 11. Complete command reference

These are the shell commands used in this guide. Run local repository commands at the repository root and package commands in the directory stated. Dashboard operations are documented in Sections 3–7 and have no local shell command. Never execute a production migration unless its explicit approval, target verification, and recovery prerequisites in Section 5 are satisfied.

### Repository setup

`git clone` is only for a first-time checkout. Omit it if you already have the repository.

```bash
git clone https://github.com/jeremi563/missing-marks-management-system.git
```

Run in a local terminal. It downloads the public repository into a new directory. GitHub authentication may be required depending on repository access. No environment variables are required.

```bash
cd ~/Desktop/missing-marks-management-system
```

Run in a local terminal to enter the existing clone; substitute its actual path if it is elsewhere. No environment variables are required.

```bash
git status --short --branch
```

Run at the repository root to inspect branch, tracking state, and uncommitted changes. No environment variables are required.

```bash
git branch --show-current
```

Run at the repository root to print the current branch. No environment variables are required.

```bash
git fetch origin
```

Run at the repository root to update remote-tracking references without changing working files. Requires GitHub access to `origin`.

```bash
git switch main
```

Run at the repository root to switch to the production branch after reviewing any local changes. No environment variables are required.

```bash
git pull --ff-only origin main
```

Run at the repository root to fast-forward local `main` from GitHub, or stop if a fast-forward is not possible. Requires GitHub access to `origin`.

```bash
test -f render.yaml
test -f frontend/vercel.json
test -f backend/prisma.config.ts
test -f backend/prisma/schema.prisma
```

Run at the repository root to confirm the deployment files exist. Each command exits successfully when its named file is present. No environment variables are required.

```bash
cd backend
```

Run from the repository root to enter the backend directory before backend package and Prisma commands. No environment variables are required.

```bash
cd frontend
```

Run from the repository root to enter the frontend directory before frontend package commands. No environment variables are required.

### Backend build and migration commands

```bash
npm ci
```

Run in `backend/` to install dependencies exactly as recorded in `backend/package-lock.json`. Requires Node.js/npm; no application environment variables are required for installation.

```bash
npm ci && npm run build
```

This is the exact Render build command. Run in `backend/`; it installs locked dependencies and runs the package build script, which generates Prisma Client. Requires Node.js/npm and the backend lockfile. It is not a production database migration.

```bash
npm run build
```

Run in `backend/` to run the backend build script and generate Prisma Client. Requires Node.js/npm, installed dependencies, and the Prisma configuration.

```bash
npm start
```

Run in `backend/` to start the API through the package script (`node src/server.js`). Render uses this as the start command. Requires backend runtime variables including `DATABASE_URL` and `JWT_SECRET`; Render supplies `PORT`.

```bash
node src/server.js
```

This is the command executed by `npm start`. Run in `backend/` only when intentionally starting the API directly for local operations. It requires the same backend runtime variables as `npm start`.

```bash
npx prisma validate
```

Run in `backend/` to validate the Prisma schema/configuration. The Prisma config selects `DIRECT_DATABASE_URL`, falling back to `DATABASE_URL`; the correct approved environment must be loaded.

```bash
npx prisma migrate status
```

Run in `backend/` to inspect the migration state for the configured database. Requires `DIRECT_DATABASE_URL` (preferred) or `DATABASE_URL` pointing to the intended staging or approved production database.

```bash
npx prisma migrate deploy
```

**[PRODUCTION DATABASE CHANGE]** Run in `backend/` only after the Section 5 approvals and checks. Applies pending committed migration files to the selected database. Requires an approved `DIRECT_DATABASE_URL`; Prisma falls back to `DATABASE_URL` if no direct URL is set.

### Frontend build and test commands

```bash
npm ci
```

Run in `frontend/` to install dependencies exactly as recorded in `frontend/package-lock.json`. Requires Node.js/npm; no application environment variables are required for installation.

```bash
npm run build
```

Run in `frontend/` to build the Vite frontend into `dist/`; this is the Vercel build command. Set `VITE_API_BASE_URL` to the intended API base for the build. Node.js/npm and installed dependencies are required.

```bash
npm run lint
```

Run in `frontend/` to run ESLint. Requires Node.js/npm and installed frontend dependencies.

```bash
npm test
```

Run in `frontend/` to run the frontend Node test files. Requires Node.js/npm and installed frontend dependencies.

```bash
npm run test:ui
```

Run in `frontend/` to run the Vitest UI suite. Requires Node.js/npm and installed frontend dependencies.

### Production health checks

```bash
curl -fsS https://<render-service-host>/health
```

Run in a local terminal, replacing the placeholder with the actual Render host. Checks API liveness. Requires network access to the Render HTTPS service; no credentials or environment variables are required.

```bash
curl -fsS https://<render-service-host>/health/ready
```

Run in a local terminal, replacing the placeholder with the actual Render host. Checks API readiness, including a database query. Requires network access to the Render HTTPS service and a functioning backend database configuration.

### Production migration shell example

Use only Bash in an authorized migration environment from `backend/`. This subshell prompts without echoing the direct URL, stops on a failed command, and clears the variable when it exits. Verify the Neon target before entering the URL.

```bash
(
  set -e
  read -rsp 'Paste approved direct Neon URL: ' DIRECT_DATABASE_URL
  printf '\n'
  export DIRECT_DATABASE_URL
  trap 'unset DIRECT_DATABASE_URL' EXIT
  npx prisma validate
  npx prisma migrate status
  npx prisma migrate deploy
  npx prisma migrate status
)
```

The prompt reads the secret into `DIRECT_DATABASE_URL`; `printf` moves the prompt to a new line; `export` makes the variable available to Prisma; `trap` clears it when the subshell exits; `set -e` stops the sequence on failure. The Prisma commands validate configuration, inspect status, apply migrations, then inspect status again. **[PRODUCTION DATABASE CHANGE]** `npx prisma migrate deploy` changes the database selected by `DIRECT_DATABASE_URL`. Do not paste the URL as a command argument, commit it, or run this block against an unverified target. If a command fails, stop and follow Section 5's failure procedure.
