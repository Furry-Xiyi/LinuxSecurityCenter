# Linux 安全中心 / Linux Security Center

基于 WinUI on Web 的 Ubuntu / Debian 桌面工具。在一个界面查看设备、账户和网络保护状态，使用 ClamAV 进行按需文件扫描，并在系统支持时管理部分安全设置。它并非 Microsoft 产品，不依赖也不替代 Microsoft Defender。

A WinUI on Web and Electron app for Ubuntu/Debian. Review local device and network security, run on-demand ClamAV scans, and manage supported system settings. Linux Security Center is independent of Microsoft and is not a replacement for Microsoft Defender.

## 安装 / Install

从 [GitHub Releases](https://github.com/Furry-Xiyi/LinuxSecurityCenter/releases) 下载与系统匹配的 DEB。Intel/AMD 64 位用 amd64，ARM 64 位用 arm64。然后从应用菜单启动，不要以 root 身份运行应用。

```sh
sudo apt install ./linux-security-center_2026.1216.3_amd64.deb
```

如果装了编号高于 2026.1216.3 的本地测试版，APT 会把这个公开版本视为降级；不会自动替换测试版。

## 功能边界 / Scope

- 快速扫描检查常见用户启动项、用户可执行目录和下载目录；完整扫描也只扫描当前用户可读的目标，不自动提权。没有 ClamAV 或病毒库时，不能运行有效扫描。
- 支持手动隔离符合条件的检测结果和可选的下载后扫描。应用关闭后不再监视下载；没有内核级实时拦截、云保护或 Defender 离线扫描。
- 防火墙、应用权限和设备状态取决于 Linux 发行版、安装的系统工具及账户权限。需要特权的操作会明确提示，并交给系统认证。
- 保护历史和隔离记录由本机保存。提交问题前请先去除个人文件路径、账户名和其他敏感信息。

## 从源码构建 / Build from source

需要 Node.js 24 或更高版本（满足 Vite 的运行要求）、npm，以及 Linux 上的 Bash、curl、unzip、sha256sum 和 dpkg-deb。下载的 Electron 归档按固定版本和 SHA-256 校验。

```sh
npm ci
npm test
npm run build
./scripts/build-deb.sh amd64
./scripts/build-deb.sh arm64
```

输出位于 release/。如已下载官方 Electron 归档，可设置 ELECTRON_ZIP 路径以复用同架构版本的文件。npm run preview 只预览界面，不提供 Electron 原生接口。

## 许可 / License

本项目采用 MIT 许可证，见 [LICENSE](LICENSE)。Microsoft Fluent UI System Icons 按其自有 MIT 许可使用，见 [src/icons/LICENSE.txt](src/icons/LICENSE.txt)；Electron、Vue 和 WinUI on Web 等依赖保留各自的许可和声明。
