# Security and Responsible Use

Private prospect records, notes, exports, source sessions, database URLs/credentials, signing keys and deployment metadata must never be committed. Keep `.env` ignored and use deployment secret storage. `.env.example` contains placeholders only. Backend credentials must not be exposed through Vite environment variables or browser bundles.

Every prospecting endpoint requires authentication and scopes records to the current user. Source URLs are allowlisted; redirects and unsupported source paths are rejected. Address verification fails closed on missing numbers, partial/ambiguous matches, incorrect locality, unsuitable precision or ineligible councils. Hidden numbers are never inferred from coordinates. CSV output escapes formula-like values.

The tool does not contact homeowners, send marketing, purchase data or classify vulnerability. Public visibility is not permission to collect, redistribute or market. Review provider terms and Australian privacy/direct-marketing obligations before commercial use. Facebook and Gumtree are authorised manual import only in this release; access restrictions are not bypassed.

This bounded release is not a substitute for production hardening: perform authenticated browser end-to-end testing, review tenant isolation for your deployment, add service-wide quotas/retention/backups and durable workers where required, and use provider-approved data feeds. Inspect migration history before applying schema changes to an existing database.

Report suspected credential exposure or a vulnerability privately to the repository maintainer. Do not include live lead records, personal details or secrets in a public issue. The MIT code licence does not grant rights to BELeEF branding, platform credentials or third-party source data.
