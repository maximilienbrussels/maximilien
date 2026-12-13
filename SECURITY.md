# Security policy

## Reporting a vulnerability

Do not disclose vulnerabilities, private data, credentials or exploit details in
public issues. Use GitHub's private vulnerability reporting when enabled for this
repository. Otherwise contact the farm through its official contact page:
https://maximilien.brussels/en/contact.

Include the affected feature, reproduction steps using test data, expected and
observed behavior, and the potential impact. Never attach real session cookies,
private keys, database exports or customer details.

No response-time guarantee or bug-bounty program is implied by this policy.

## Change requirements

Security-sensitive changes need focused regression tests, server-side identity
and permission checks, input validation, and non-disclosing errors. Preserve CSRF
protection for cookie-authenticated writes and verify webhook signatures.
Use deployment secrets for credentials. Review migrations and backups before any
production database change. Only test systems and accounts you are authorized to use.
