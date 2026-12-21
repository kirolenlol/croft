#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v node >/dev/null
command -v pnpm >/dev/null
target="$HOME/Library/Application Support/Croft/app"
launcher="$HOME/Applications/Croft.command"
if [[ -e "$target" || -e "$launcher" ]]; then echo "An existing Croft installation was found."; exit 1; fi
mkdir -p "$target" "$HOME/Applications"
for item in apps/server/{src,tests,package.json} apps/web/{src,public,package.json,index.html,vite.config.ts} packages/shared/{src,package.json} package.json tsconfig.json pnpm-lock.yaml pnpm-workspace.yaml LICENSE; do
  mkdir -p "$target/$(dirname "$item")"
  cp -R "$item" "$target/$item"
done
cd "$target"
pnpm install --frozen-lockfile
pnpm build
cat > "$launcher" <<'END'
#!/bin/bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$HOME/Library/Application Support/Croft/app" || exit 1
echo "Open http://127.0.0.1:4310 when Croft is ready. Close this window to stop."
exec pnpm start
END
chmod 700 "$launcher"
echo "Launch Croft.command from your Applications folder."
