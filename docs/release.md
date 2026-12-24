# Release checklist

## Install locally

The published package needs only Node 22.13+: run `npx croft-town`. The rest of this section covers source installs.

Use Node 22.13+ and pnpm 10.29.3. The [quick start](../README.md) runs directly from source. For a per-user installation from a trusted source archive use PowerShell `./install/Install.ps1` on Windows or `bash install/Install.command` on macOS. These scripts build the app, require network access for dependencies and refuse to overwrite an existing installation. The Windows launcher lives in Start and the macOS launcher in ~/Applications. Open http://127.0.0.1:4310 after starting it. These are unsigned source installers. Follow your operating system’s normal application trust policies. Both installers check for Node 22.13+ and pnpm 10, and remove a partial installation if a step fails. On Windows, prefer `npx croft-town`: the source installer uses unsigned build tools that a locked-down PC may block.

To uninstall, stop Croft, then delete the app folder and launcher: on Windows `%LOCALAPPDATA%\Croft` and `Croft` in the Start menu Programs folder; on macOS `~/Library/Application Support/Croft` and `~/Applications/Croft.command`. Your town data lives separately in CROFT_HOME (default `~/.croft`). Back it up or delete it yourself.

## Preserve a town

1. Pause and stop Croft. Store backups outside the repo, synced folders and web roots. Protect them with encrypted storage. The journal includes plaintext private chats, generated code, account identifiers and history.
2. Run `pnpm backup NEW_FOLDER`. Croft snapshots SQLite, checks integrity and copies recorded files. Only completed backups have a croft-backup-v1 marker. Protect the backup against tampering. No environment, vault, master key or CLI session is included.
3. Run `pnpm restore BACKUP_FOLDER NEW_HOME` for your own trusted backup. It refuses an existing destination. Set CROFT_HOME to the absolute path of NEW_HOME. Review the host environment and disable external integrations before starting. The restored town starts paused, disconnected from Notion, with banking and publishing disabled. Reconnect accounts and review queued tasks before resuming.
4. Croft upgrades unversioned databases on startup and refuses newer schema versions. Keep the original data folder for rollback.

## Publish a version

1. Update `version` in package.json and add a section to CHANGELOG.md. Merge to main with all checks passing.
2. Push a matching tag, for example `git tag v0.1.0` then `git push origin v0.1.0`. The Release workflow tests, packs and drafts a GitHub release with the package and its checksum. Review and publish the draft.
3. The first npm version is published by hand from the drafted package: `npm publish ./croft-town-0.1.0.tgz`. After that, set up [trusted publishing](https://docs.npmjs.com/trusted-publishers) for `release.yml` with only staged publishing allowed, and add the repository variable `NPM_STAGE` with the value `true`. Later tags upload to npm's staging area, where a maintainer approves them with two-factor authentication.

`pnpm build`, `pnpm package` and `pnpm package:check` build and test the package locally without publishing.

## Public release gates

Current status, with evidence for each gate: [release-readiness.md](release-readiness.md).

### Before going public

- All pull request checks pass: frozen install, typecheck, lint, production build, tests, Chrome UI test, production dependency audit, the npm package on three systems, both source installers and the Docker browser test.
- The 72-hour endurance test finishes with intermittent outages, restarts, and a backup and restore.
- The maintainer completes real work with ChatGPT and at least one other provider, including cancelling a task and disconnecting the account.
- Repository contents and history are scanned for credentials and private data. Keep secrets, runtime state, local backups and private test artifacts outside source control.

Then make the repository public. Immediately afterwards, enable private vulnerability reporting (`gh api -X PUT repos/OWNER/REPO/private-vulnerability-reporting`) and confirm the Security tab offers **Report a vulnerability**, since SECURITY.md depends on it.

### After launch

The optional services below are off by default. The README and changelog must keep calling them experimental, or simulated only, until their check passes.

- An independent security review. Do not recommend unattended payments, posting or publishing before it is done.
- The remaining sign-ins with authorized test accounts, including quota exhaustion.
- Notion sync, Telegram, and remote access on a physical phone.
- GitHub draft PRs and Vercel previews in isolated projects, and social integrations with approved test accounts.
- Stripe transfers. The adapter only accepts live keys, so it needs a safe test mode first.
- Both source installers, and `npx croft-town` on a Mac, tried by hand on clean machines.
- Backup and recovery on a copy of a long-running town.
