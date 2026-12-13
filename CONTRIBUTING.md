# Contributing

Discuss significant feature, schema or authentication changes before implementation.
Keep changes focused and preserve the farm's Dutch, French and English experience.

1. Use Bun and the committed lockfile.
2. Keep private credentials in an untracked environment file or deployment secret store.
3. Add a regression test for changed authorization, payment or loyalty rules.
4. Run focused tests, then the documented validation commands in the README.
5. Describe the user-visible change, tests performed and any provider-dependent checks not performed.

Never use real customer data in fixtures or screenshots. Report security issues
privately according to SECURITY.md rather than through a public issue.
