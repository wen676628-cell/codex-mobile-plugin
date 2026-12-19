# Codex Mobile plugin

Codex 桌面端插件，用于启动 **Codex Mobile Bridge** 的手机配对流程。

插件做两件事：

- 在后台启动 Codex Bridge，并打开只监听 `127.0.0.1` 的配对页面；
- 把二维码、`codexremote://pair` 链接、同一 Wi-Fi / Cloudflare 隧道 / Alma Relay 等连接方案交给 Codex，并保持进程运行。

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

需要不同网络访问时，在提示里说明“用任意网络/隧道配对”，插件会改用 `cloudflared` 临时隧道。需要长期远程访问时，在电脑端配置 `ALMA_RELAY_URL` 或 `BRIDGE_PUBLIC_URL` 后再启动配对。

没有安装 Codex 插件时，也可以直接用公开 CLI 启动同一流程：

```powershell
npx -y github:wen676628-cell/codex-mobile-plugin pair --remote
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
- 任意网络：安装 `cloudflared` 后选择 tunnel 模式
- 插件优先使用自带的 `scripts/codex-mobile-cli.cjs`；设置 `CODEX_MOBILE_REPO` 时也可改用本地 Bridge 源码

## 本地开发

设置 `CODEX_MOBILE_REPO` 指向本地 `codex-mobile-remote` 仓库，或把当前目录切到该仓库内。构建后会直接运行：

```text
node apps/bridge/dist/pair-cli.js --remote --json
```

## 许可

MIT
