#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
case "${1:-amd64}" in
  amd64) platform=x64; arch=amd64; sha=12d485d751fd7b301898d7186704f8826e639d9d246be12edc7f3bb0090e768d;;
  arm64) platform=arm64; arch=arm64; sha=34f0aa414768e9703a00dc64fcd9e318ed4a65fa182e4ccac5e6b2e86c1121a8;;
  *) echo "用法：$0 [amd64|arm64]"; exit 2;;
esac
version=$(node -p 'require("./package.json").version')
electron=45.7.0
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
archive="${ELECTRON_ZIP:-$tmp/electron.zip}"
if [[ ! -f "$archive" ]]; then
  curl -fL --retry 2 "https://github.com/electron/electron/releases/download/v$electron/electron-v$electron-linux-$platform.zip" -o "$archive"
fi
printf '%s  %s\n' "$sha" "$archive" | sha256sum --check
test -f dist/index.html || npm run build
root="$tmp/pkg"
program="$root/opt/linux-security-center"
mkdir -p "$program/resources/app" "$root/DEBIAN" "$root/usr/bin" "$root/usr/share/applications" "$root/usr/share/icons/hicolor/128x128/apps" "$root/usr/share/doc/linux-security-center"
unzip -q "$archive" -d "$program"
app="$program/resources/app"
cp -a dist electron package.json assets "$app/"
mkdir -p "$app/notices"
cp node_modules/winuionweb/{LICENSE,THIRD_PARTY_NOTICES.md} "$app/notices/"
cp node_modules/winuionweb/src/assets/Fonts/FluentSystemIcons.LICENSE.txt "$app/notices/"
cp node_modules/vue/LICENSE "$app/notices/Vue.LICENSE"
cp src/icons/LICENSE.txt "$app/notices/SecurityIcons.LICENSE"
cp README.md LICENSE "$root/usr/share/doc/linux-security-center/"
chmod 4755 "$program/chrome-sandbox"
ln -s /opt/linux-security-center/electron "$root/usr/bin/linux-security-center"
install -m644 assets/shield.png "$root/usr/share/icons/hicolor/128x128/apps/linux-security-center.png"
install -Dm644 packaging/linux-security-center.desktop "$root/usr/share/applications/linux-security-center.desktop"
install -Dm644 packaging/io.github.furryxiyi.LinuxSecurityCenter.metainfo.xml "$root/usr/share/metainfo/io.github.furryxiyi.LinuxSecurityCenter.metainfo.xml"
size=$(du -sk "$root"|cut -f1)
cat > "$root/DEBIAN/control" <<CONTROL
Package: linux-security-center
Version: $version
Architecture: $arch
Maintainer: Linux Security Center
Installed-Size: $size
Section: admin
Priority: optional
Depends: libgtk-3-0t64 | libgtk-3-0, libnss3, libasound2t64 | libasound2, libgbm1, libx11-xcb1, libxss1, libxkbcommon0, libsecret-1-0, libatspi2.0-0, util-linux
Recommends: clamav, clamav-freshclam, fonts-noto-cjk, apparmor-utils
CONTROL
cat packaging/debian-description >> "$root/DEBIAN/control"
mkdir -p release
dpkg-deb --root-owner-group -Zgzip -z2 --build "$root" "release/linux-security-center_${version}_${arch}.deb"
