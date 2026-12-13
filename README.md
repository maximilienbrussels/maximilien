<div align="center">

<img src="public/pers/logo-maximilien-terracotta.svg" alt="Maximilien" width="280" />

# Maximilien

**Une ferme au cœur de Bruxelles. Een boerderij in het hart van Brussel.**

The digital home of La Ferme du Parc Maximilien: discover the farm, plan a visit,
learn about its animals and support a living green space in the city.

[Website](https://maximilien.brussels) · [Press room](https://maximilien.brussels/en/press) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

![React](https://img.shields.io/badge/React-19-2A4736?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-2A4736?style=flat-square)
![TanStack Start](https://img.shields.io/badge/TanStack-Start-2A4736?style=flat-square)
![Languages](https://img.shields.io/badge/Languages-NL%20%7C%20FR%20%7C%20EN-B96343?style=flat-square)

</div>

## The application

| Experience | What it includes |
| --- | --- |
| Discover & visit | Farm information, animals, activities, practical information and partners |
| Farm shop & bookings | Products, orders, pickup codes, visit bookings and payment integrations |
| Member account | Digital member card, Hoefjes loyalty history and Google Wallet integration |
| Academy | Educational content, server-graded exams and certificates |
| Staff & field tools | Permission-controlled administration, scanner and field-app offline support |
| Multilingual access | Dutch, French and English content, with light and dark themes |

## A look inside

Real screenshots of the public application, without customer or staff data.

![Maximilien desktop homepage](docs/screenshots/home.png)

<details>
<summary>Mobile experience and dark theme</summary>

<img src="docs/screenshots/home-mobile.png" alt="Maximilien mobile homepage" width="360" />

![Partners in dark mode](docs/screenshots/partners-dark.png)

</details>

## Architecture

```text
Browser — React 19 · TanStack Router · Tailwind CSS
    │
TanStack Start — server functions and HTTP routes
    ├── Application-owned authentication and permission checks
    ├── PostgreSQL — accounts, bookings, orders, education and loyalty
    └── Integrations — S3-compatible storage, email, payments and Wallet
```

The current authentication implementation uses application-owned PostgreSQL
accounts, bcrypt password hashes, signed tokens and encrypted HttpOnly session
cookies. **Better Auth is a migration target, not the current implementation.**
The database adapter currently uses the Neon HTTP driver; moving to a generic
PostgreSQL driver is still required for fully portable deployment.

## Local development

Use **Bun** (the repository includes `bun.lock`) and a current Node.js LTS runtime.
From your local clone:

```sh
bun install --frozen-lockfile
bun run dev
```

Configure environment variables in a local, untracked environment file or your
hosting platform's secret store. Never commit credentials.

| Configuration | Purpose |
| --- | --- |
| `DATABASE_URL` | Server-side PostgreSQL connection |
| `AUTH_JWT_SECRET` | Random application session secret, at least 32 characters |
| `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_CLIENT_EMAIL`, `GOOGLE_WALLET_KEY` | Google Wallet issuer and signing service account |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME` | S3-compatible storage location |
| `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_PUBLIC_URL_PREFIX` | Upload credentials and public media address |

Additional email, payment and OAuth credentials are feature-specific. Review the
corresponding server-side integration before enabling a feature. Missing database
configuration can produce empty fallback results; this does **not** mean account,
booking or purchase flows are operational. Missing Wallet credentials should show
a clear unavailable message while keeping the on-site member card visible.

### Database setup

Application SQL migrations are under `neon/neon/migrations/`, with a production
schema reference under `db/baseline/`. A separate migration tree also exists under
`drizzle/`; **do not apply both trees blindly**. Review the migration source of
truth, backup strategy and existing schema before initializing or upgrading a database.
Never run a development migration against production without review.

### Validation

```sh
bun run test -- --maxWorkers=2
bun run lint
bun run build
```

Focused regression tests live under `src/test/` and `tests/`. Check authenticated
flows with an appropriately authorized test account; public screenshots alone
cannot validate payments, loyalty transactions or Wallet issuance.

## Security principles

- Authenticate and authorize on the server, not only in page navigation.
- Protect cookie-authenticated writes against cross-site requests.
- Use authoritative stored member balances when issuing Wallet passes.
- Keep service credentials and private signing keys out of client bundles and logs.
- Preserve append-only loyalty records, daily earning limits and staff self-award protection.
- Grade Academy exams against server-issued sessions and lock the first answer.

See [SECURITY.md](SECURITY.md) for responsible disclosure. These are implementation
principles, not a claim of external certification or a completed security audit.

## Deployment readiness

Independent hosting is the target. Build-tool integration, legacy compatibility
paths and some provider adapters still require work before this repository can be
called fully platform-independent. Keep the existing safeguards intact during that
transition. See [the current work list](roadmap.md) for remaining verification and
provider configuration; no successful production deployment is implied here.

## Project layout

```text
src/components/       Public pages, account and staff interfaces
src/routes/           Page routes and HTTP endpoints
src/lib/              Server functions, security and integration helpers
src/test/ · tests/    Regression tests
public/               Public branding and static resources
neon/neon/migrations/ Application SQL migrations
```

## Contributing & ownership

Read [CONTRIBUTING.md](CONTRIBUTING.md) before proposing changes. This repository
contains the farm's application and brand resources; no open-source license is
currently declared. Do not assume reuse rights for code, photographs or partner marks.

Digital architecture and platform development by
[delplanche.cloud](https://delplanche.cloud).
