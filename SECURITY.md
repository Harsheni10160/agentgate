# Security

AgentGate is a security tool, so it must hold itself to that standard.

- **Fail safe:** internal errors, bad input or an invalid `agentgate.yaml` produce `ask`, never `allow`.
- **Deterministic decisions:** rules parse SQL/shell structurally. The LLM only writes explanations.
- **No secrets in repo:** keys live in `.env` / Vercel env vars. Supabase service-role key is server-only.
- **Slack requests are signature-verified** before an approval is changed.
- **Known limits (be honest with judges):** regex-level shell matching can be bypassed by heavy obfuscation (e.g. `eval $(echo ... | base64 -d)`); this is mitigated by approval on production targets, and is listed as future work.

Report vulnerabilities privately via [GitHub Security Advisories](https://github.com/srimanh/agentgate/security/advisories/new).
