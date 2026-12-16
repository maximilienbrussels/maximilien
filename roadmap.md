# Migration roadmap

- [ ] Complete the full 1:1 source audit across public, admin, field, auth, database and integrations.
- [ ] Resolve confirmed security and code-quality gaps in priority order, verifying each step.
- [ ] Verify and remediate all 13 handoff security findings with focused regression tests. (Done: masked booking lookup, no Hoefjes self-award, canceled orders unpayable and without pickup pass, catalog-only ordering, Bluesky log privacy. Next: rotating signed member QR.)
- [ ] Complete Wallet/Hoefjes: post-scan sync, rotating QR, admin corrections and ticket/loyalty separation. (Done: official Google badges on every Wallet button, seasonal pass colours/messages, Christmas and winter pass engravings.)
- [ ] Seasonal look: pass engravings for spring, summer, autumn and the other feast days; festive site accents beyond snow and the logo star. (Done 1 Dec–6 Jan: quiet snow, Santa hat dropping onto the logo horn with pompon to the back, one sleigh pass per visit, snow on the footer edge, festive tab icon. Next: festive photos/illustrations, startup screen.)
- [ ] Complete French worksheets, the public HTML sitemap and ROUT structured-data checks.
- [ ] Move speech transcription/synthesis to the chosen direct provider and verify it with credentials.
- [x] Target confirmed: restore own Neon accounts and original login methods, preserving security fixes.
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

- [ ] Inloggen herstellen: eigen Neon-accounts, versleutelde sessiecookie, oorspronkelijke aanmeldopties en tweede stap; controle en ontbrekende providerinstellingen.
