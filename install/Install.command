#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Keep the user's own Node (nvm, volta) first; Homebrew is only a fallback.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
command -v node >/dev/null || { echo "Install Node.js 22.13 or later."; exit 1; }
command -v pnpm >/dev/null || { echo "Install pnpm 10: npm install -g pnpm@10.29.3"; exit 1; }
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' || { echo "Croft needs Node.js 22.13 or later."; exit 1; }
[[ "$(pnpm --version)" == 10.* ]] || { echo "Croft needs pnpm 10."; exit 1; }
target="$HOME/Library/Application Support/Croft/app"
launcher="$HOME/Applications/Croft.command"
if [[ -e "$target" || -e "$launcher" ]]; then echo "An existing Croft installation was found."; exit 1; fi
mkdir -p "$target" "$HOME/Applications"
# A failed install must not block the next attempt.
trap 'rm -rf "$target"' ERR
for item in apps/server/{src,tests,package.json} apps/web/{src,public,package.json,index.html,vite.config.ts} packages/shared/{src,package.json} package.json tsconfig.json pnpm-lock.yaml pnpm-workspace.yaml LICENSE; do
  mkdir -p "$target/$(dirname "$item")"
  cp -R "$item" "$target/$item"
done
cd "$target"
pnpm install --frozen-lockfile
pnpm build
cat > "$launcher" <<'END'
#!/bin/bash
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
cd "$HOME/Library/Application Support/Croft/app" || exit 1
echo "Open http://127.0.0.1:4310 when Croft is ready. Close this window to stop."
exec pnpm start
END
chmod 700 "$launcher"
trap - ERR
echo "Launch Croft.command from your Applications folder."
