# Security

Croft is a single-user local application. Keep it on a trusted computer. Do not expose either port to a network, publish a tunnel, or share the data directory. Loopback access is not authentication. Other local processes can use the API. Use one Croft process per data directory.

## Reporting

Report vulnerabilities privately with GitHub’s private vulnerability reporting: open the repository’s **Security** tab and choose **Report a vulnerability** (https://github.com/kirolenlol/croft/security/advisories/new). Do not open a public issue with exploit details. Include the version, operating system, sanitized reproduction steps and observed effect. Never send real credentials, prompts, database files or generated workspaces.

Keep Croft’s private Codex, Copilot and Qwen profiles and OAuth callback URLs out of reports. Use Settings → Subscription → Sign out to disconnect the Croft session.

If a key may have leaked, pause Croft, stop the server and revoke the key at the provider. Replace it through Settings before resuming. Review recent activity and the provider’s usage dashboard.

For private phone access use the [Tailscale guide](docs/phone.md). See [safety boundaries](docs/safety.md) for key storage, budgets and tool isolation.
