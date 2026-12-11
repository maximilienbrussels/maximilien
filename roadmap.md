# Migration roadmap

- [ ] Complete the full 1:1 source audit across public, admin, field, auth, database and integrations.
- [ ] Resolve confirmed security and code-quality gaps in priority order, verifying each step.
- [ ] Verify and remediate all 13 handoff security findings with focused regression tests.
- [ ] Complete Wallet/Hoefjes: official badges, seasonal passes, post-scan sync, rotating QR, admin corrections and ticket/loyalty separation.
- [ ] Complete French worksheets, the public HTML sitemap and ROUT structured-data checks.
- [ ] Move speech transcription/synthesis to the chosen direct provider and verify it with credentials.
- [ ] Confirm whether the target architecture keeps Cloud auth/database or restores the documented Neon/custom-auth design. (Cloud remains unchanged pending answer.)
- [x] Clone and inspect the GitHub source without executing it.
- [x] Record detected capabilities in the migration ledger.
- [x] Enable Lovable Cloud and preserve generated integration files.
- [x] Import the React/TanStack application, assets, tests and configuration.
- [x] Install missing dependencies while preserving target TanStack versions.
- [ ] Complete the database schema and verify all access rules in Lovable Cloud. (Public farm baseline, profiles and roles are created.)
- [ ] Finish authentication migration and original-ID mapping. (Cloud email/Google sign-in is wired; user export is missing.)
- [ ] Preserve and verify Stripe, storage, email, AI, social, API and webhook integrations.
- [x] Run build, routing and focused tests; fix migration regressions. (Build clean; 13 focused tests pass.)
- [x] Verify the public homepage and staff sign-in screen in the preview.
- [ ] Verify representative account, admin, CRUD, payment and retained-provider flows.
- [ ] Rebuild MFA and passkeys for Cloud; legacy custom-token versions are disabled.
- [ ] Hand off missing application/user record exports and retained-provider credentials.

- [ ] Inloggen herstellen: originele 6 aanmeldopties terug + Google 404 oplossen (wacht op keuze gebruiker)
