# Codex Mobile plugin

Codex 桌面端插件，用于启动 **Codex Mobile Bridge** 的手机配对流程。

插件做两件事：

- 在后台启动 Codex Bridge，并打开只监听 `127.0.0.1` 的配对页面；
- 把二维码、`codexremote://pair` 链接、同一 Wi-Fi / OpenTunnel 固定域名 / Cloudflare / Serveo / Alma Relay 等连接方案交给 Codex，并保持进程运行。

最新版本：[v0.1.7](https://github.com/wen676628-cell/codex-mobile-plugin/releases/tag/v0.1.7)（含 npm 包、单文件 CLI 与校验和）。

v0.1.7 修复会话同步：Bridge 不再把工作区固定在插件缓存目录，默认自动发现所有 Codex 会话与项目；手机端会话列表、项目列表与电脑端保持一致（设置 `BRIDGE_WORKSPACES` 时才限制为指定目录）。

插件内自带打包后的 Bridge CLI（`scripts/codex-mobile-cli.cjs`），配对启动不依赖 GitHub 网络；只需要本机已安装 Node.js 22+ 和 Codex。

## 安装

```powershell
codex plugin marketplace add wen676628-cell/codex-mobile-plugin
codex plugin add codex-mobile@codex-mobile
```

安装后打开 Codex 桌面端，在 Plugins 里启用 **Codex Mobile**。

## 使用

在 Codex 输入：

```text
$codex-mobile-pair
```

或者直接说：

```text
启动 Codex Mobile 手机配对
```

插件会调用 `pair_device` 工具：

1. 启动 Codex Bridge（默认绑定 `0.0.0.0:8787`，同一 Wi-Fi 可访问）；
2. 打开 `http://127.0.0.1:8788` 配对页面；
3. 返回二维码、配对链接和当前可用的网络方案；
4. 在手机端打开 Codex Mobile，扫码，或粘贴 `codexremote://pair...` 链接。

默认的 `pair_device` 会同时保留同一 Wi-Fi 地址，并尝试不同网络方案：

- OpenTunnel 固定域名（优先，`https://<route>.<id>.opentunnel.xyz`，电脑重启后地址不变）
- Cloudflare Quick Tunnel（OpenTunnel 不可用时）
- Serveo SSH 隧道（Cloudflare 429 / 不可用时自动回退）
- Alma Relay（配置 `ALMA_RELAY_URL` 后）
- Tailscale 100.x 私有地址（自动发现）
- 已命名 Cloudflare / ngrok / frp 等 HTTPS（配置 `BRIDGE_PUBLIC_URL` 后）
- 手动粘贴配对链接（手机端点“粘贴链接”）

配对页面会列出所有当前可用路线和需要配置的路线命令；默认二维码是**全部路线合并链接**，扫一次即可，手机会自动在公网 / Tailscale / 同一 Wi-Fi 之间选择。

没有安装 Codex 插件时，也可以直接用公开 CLI 启动同一流程：

```powershell
npx -y github:wen676628-cell/codex-mobile-plugin pair --remote --tunnel
```

## 工具

| 工具 | 作用 |
| --- | --- |
| `pair_device` | 启动 Bridge、打开本机配对页面并返回链接 |
| `pairing_status` | 查看当前配对状态和链接 |
| `stop_pairing` | 停止 Bridge，断开手机连接 |

## 运行环境

- Node.js 22+
- Codex CLI/Desktop，支持 plugins 和 MCP
- 同一 Wi-Fi：电脑与手机在同一局域网，放行防火墙中的 Node.js
- 任意网络（自动）：`pair --remote --tunnel` 先试 OpenTunnel 固定域名，失败再试 Cloudflare Quick Tunnel，遇到 429 或不可用时自动回退 Serveo SSH 隧道
- 任意网络（其他方案）：`--relay https://relay.example.com`、Tailscale 100.x、`--public-url https://你的固定HTTPS地址`（ngrok / frp / 命名 Cloudflare Tunnel），配对页面会全部列出
- 插件优先使用自带的 `scripts/codex-mobile-cli.cjs`；设置 `CODEX_MOBILE_REPO` 时也可改用本地 Bridge 源码

## 本地开发

设置 `CODEX_MOBILE_REPO` 指向本地 `codex-mobile-remote` 仓库，或把当前目录切到该仓库内。构建后会直接运行：

```text
node apps/bridge/dist/pair-cli.js --remote --json
```

## 许可

MIT
