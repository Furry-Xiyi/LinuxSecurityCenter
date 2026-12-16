# Linux Security Center

[简体中文](README.md) · English

Linux Security Center is a desktop app for Ubuntu and Debian, built with WinUI on Web and Electron. It shows device, account, and network protection status in one place, runs on-demand ClamAV file scans, and lets you manage supported security settings. It is independent of Microsoft and does not require or replace Microsoft Defender.

## Install

Download the DEB for your architecture from [GitHub Releases](https://github.com/Furry-Xiyi/LinuxSecurityCenter/releases): choose amd64 for 64-bit Intel or AMD, or arm64 for 64-bit ARM. Use the filename you downloaded, for example:

```sh
sudo apt install ./linux-security-center_2026.1216.3_amd64.deb
```

Open Linux Security Center from the application menu. Do not run the app as root. APT treats installing a release with a lower version number than your installed preview as a downgrade; it will not replace the preview automatically.

## What it can and cannot do

- Quick scans check common user startup locations, user executable directories, and Downloads. Full scans only cover files the current user can read and do not request elevated privileges. Scanning requires ClamAV and its signature database.
- You can manually quarantine eligible detections and optionally scan completed downloads. Download monitoring stops when the app closes. There is no kernel-level real-time blocking, cloud protection, or Microsoft Defender Offline scanning.
- Firewall controls, app permissions, and device status depend on your Linux distribution, installed system tools, and account permissions. Actions requiring elevated privileges prompt through the operating system.
- Protection history and quarantine records are stored locally. Remove personal file paths, account names, and other sensitive data before filing an issue.

## Build from source

You need Node.js 24 or later, npm, and the following Linux tools: Bash, curl, unzip, sha256sum, and dpkg-deb. The build pins the Electron version and verifies the downloaded archive against its SHA-256 checksum.

```sh
npm ci
npm test
npm run build
./scripts/build-deb.sh amd64
./scripts/build-deb.sh arm64
```

Packages are written to `release/`. If you already downloaded the official Electron archive, set `ELECTRON_ZIP` to its path and make sure its architecture matches your target. `npm run preview` previews the UI without Electron's native APIs.

## License

This project is licensed under the [MIT License](LICENSE). Microsoft Fluent UI System Icons use their own [MIT license](src/icons/LICENSE.txt). Electron, Vue, WinUI on Web, and other dependencies retain their respective licenses and notices.
