#!/bin/bash
# Builds the app, signs it with your Apple Development certificate, installs it in ~/Applications and opens it.
set -euo pipefail
cd "$(dirname "$0")/.."

app_name="Multica Review.app"
built_app="build/Build/Products/Release/$app_name"
installed_app="$HOME/Applications/$app_name"
team_file="app/Local.xcconfig"

if [ ! -f "$team_file" ]; then
  identity=$(security find-identity -v -p codesigning | sed -n 's/.*"\(Apple Development: .*\)"$/\1/p' | head -n 1)
  if [ -z "$identity" ]; then
    echo "No Apple Development certificate found. Add your Apple Account in Xcode, under Settings > Accounts, then create the certificate under Manage Certificates." >&2
    exit 1
  fi
  # The certificate's organizational unit is the team id.
  team=$(security find-certificate -c "$identity" -p | openssl x509 -noout -subject -nameopt multiline | sed -n 's/^ *organizationalUnitName *= *//p' | head -n 1)
  if [ -z "$team" ]; then
    echo "The certificate \"$identity\" names no team. Write DEVELOPMENT_TEAM = <your team id> in $team_file." >&2
    exit 1
  fi
  echo "DEVELOPMENT_TEAM = $team" > "$team_file"
fi

pnpm install --frozen-lockfile
pnpm build:app

mkdir -p "$HOME/Applications"
rm -rf "$installed_app"
ditto "$built_app" "$installed_app"
open "$installed_app"

echo "Installed $app_name in ~/Applications. Turn it on in Safari, under Settings > Extensions."
