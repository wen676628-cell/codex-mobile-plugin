#!/usr/bin/env node
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const BRIDGE_REPOSITORY = "github:wen676628-cell/codex-mobile-remote";
const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const TOOLS = [
  {
    name: "pair_device",
    description:
      "Start Codex Bridge and show the Codex Mobile pairing dashboard, QR code, and codexremote:// pairing link. Keep the bridge running after the tool returns.",
    inputSchema: {
      type: "object",
      properties: {
        network: {
          type: "string",
          enum: ["auto", "lan", "tunnel"],
          description:
            "auto = LAN plus a public tunnel (Cloudflare first, Serveo SSH fallback) and every other configured route; lan = same Wi-Fi only; tunnel = force public tunnel attempt.",
          default: "auto",
        },
        workspace: {
          type: "string",
          description:
            "Optional absolute workspace directory to restrict the phone to. Omit it to expose all Codex sessions across workspaces.",
        },
        open_dashboard: {
          type: "boolean",
          description:
            "Open the loopback pairing dashboard in the computer's default browser. Defaults to true.",
          default: true,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "pairing_status",
    description:
      "Check whether a Codex Mobile pairing bridge is running and return its pairing link and dashboard URL.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "stop_pairing",
    description:
      "Stop the Codex Mobile pairing bridge started by this plugin and disconnect the phone connection.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

let session = null;
let lastExit = null;

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function reply(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function fail(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

function textResult(text, isError = false) {
  return { content: [{ type: "text", text }], isError };
}

function isBridgeRepo(candidate) {
  return (
    candidate &&
    existsSync(join(candidate, "apps", "bridge", "package.json")) &&
    existsSync(join(candidate, "apps", "bridge", "src", "pair-cli.ts"))
  );
}

function findBridgeRepo() {
  const direct = [
    process.env.CODEX_MOBILE_REPO,
    process.env.CODEX_MOBILE_BRIDGE_DIR,
    resolve(process.cwd()),
    join(homedir(), ".codex-mobile-remote"),
    join(homedir(), "codex-mobile-remote"),
  ];
  for (const candidate of direct) {
    if (!candidate) continue;
    const absolute = resolve(candidate);
    if (isBridgeRepo(absolute)) return absolute;
  }
  return null;
}

function quoteForShell(value) {
  if (/^[A-Za-z0-9_./:=@+-]+$/.test(value)) return value;
  return `"${value.replaceAll('"', '\\"')}"`;
}

function buildLaunch(options) {
  const args = [
    options.network === "lan" ? "--remote" : "--tunnel",
    "--json",
  ];
  if (options.open_dashboard === false) args.push("--no-open");
  if (options.workspace) args.push("--workspace", options.workspace);

  const bundledCli = join(PLUGIN_ROOT, "scripts", "codex-mobile-cli.cjs");
  if (existsSync(bundledCli)) {
    return {
      command: process.execPath,
      args: [bundledCli, ...args],
      cwd: process.cwd(),
      shell: false,
      source: "bundled Bridge CLI",
    };
  }

  const localRepo = findBridgeRepo();
  if (localRepo) {
    const built = join(localRepo, "apps", "bridge", "dist", "pair-cli.js");
    if (existsSync(built)) {
      return {
        command: process.execPath,
        args: [built, ...args],
        cwd: localRepo,
        shell: false,
        source: "local build",
      };
    }
    const tsxArgs = ["--yes", "tsx", "apps/bridge/src/pair-cli.ts", ...args];
    if (process.platform === "win32") {
      return {
        command: ["npx", ...tsxArgs].map(quoteForShell).join(" "),
        args: [],
        cwd: localRepo,
        shell: true,
        source: "local source",
      };
    }
    return {
      command: "npx",
      args: tsxArgs,
      cwd: localRepo,
      shell: false,
      source: "local source",
    };
  }

  const npxArgs = ["--yes", BRIDGE_REPOSITORY, "pair", ...args];
  if (process.platform === "win32") {
    return {
      command: ["npx", ...npxArgs].map(quoteForShell).join(" "),
      args: [],
      cwd: process.cwd(),
      shell: true,
      source: "GitHub package",
    };
  }
  return {
    command: "npx",
    args: npxArgs,
    cwd: process.cwd(),
    shell: false,
    source: "GitHub package",
  };
}

function formatRoutes(details) {
  function routeLabel(endpoint) {
    if (endpoint.kind === "lan") return "同一 Wi-Fi";
    if (endpoint.kind === "tailscale") return "Tailscale 私有网络";
    if (endpoint.kind === "relay") return "任意网络 · Alma Relay / 自建中继";
    if (endpoint.kind === "configured") return "已配置地址";
    if (endpoint.kind === "public") {
      const host = (() => {
        try {
          return new URL(endpoint.url).hostname.toLowerCase();
        } catch {
          return "";
        }
      })();
      if (host.includes("opentunnel.xyz")) return "任意网络 · OpenTunnel（固定域名）";
      if (host.includes("trycloudflare.com")) return "任意网络 · Cloudflare 隧道";
      if (host.includes("serveousercontent.com") || host.includes("serveo.net")) {
        return "任意网络 · Serveo 隧道";
      }
      return "任意网络 · 公网 HTTPS";
    }
    return endpoint.label;
  }
  const routes = (details.endpoints ?? [])
    .filter((endpoint) => endpoint.kind !== "loopback" && endpoint.pairingLink)
    .map((endpoint) => `- ${routeLabel(endpoint)}: ${endpoint.url}\n  ${endpoint.pairingLink}`);
  return routes.length ? routes.join("\n") : "- 暂无手机可达地址";
}

function hasCrossNetworkRoute(details) {
  return (details.endpoints ?? []).some(
    (endpoint) =>
      endpoint.kind === "public" ||
      endpoint.kind === "relay" ||
      endpoint.kind === "tailscale",
  );
}

function formatPairing(details, source) {
  const dashboard = details.dashboardUrl
    ? `\n配对页面（仅本机）：${details.dashboardUrl}`
    : "";
  const missingCrossNetwork = !hasCrossNetworkRoute(details);
  return [
    "Codex Mobile 配对已启动。",
    dashboard,
    "",
    `主配对链接：${details.pairingLink ?? "无"}`,
    "",
    "可用连接方案：",
    formatRoutes(details),
    "",
    ...(missingCrossNetwork
      ? [
          "注意：当前没有可用的跨网地址（Cloudflare 与 Serveo 均未连通，也没有配置 Relay / Tailscale / 固定 HTTPS）。",
          "不同网络请任选一种后重新配对：",
          "  1) Tailscale：电脑和手机登录同一 Tailscale 账号，再运行一次 pair_device",
          "  2) 自建/托管 Relay：设置 ALMA_RELAY_URL 后重新运行",
          "  3) OpenTunnel 固定域名：npx -y github:wen676628-cell/codex-mobile-plugin pair --remote --opentunnel",
          "  4) 已有 HTTPS 隧道：npx -y github:wen676628-cell/codex-mobile-plugin pair --remote --public-url https://你的公网地址",
          "  5) 同一 Wi-Fi：直接使用上面的局域网地址，无需跨网",
          "",
        ]
      : []),
    "不同网络方案：OpenTunnel 固定域名（优先，重启不变）、Cloudflare / Serveo 自动回退、Alma Relay、Tailscale 私有网络、已命名 Cloudflare/ngrok/frp HTTPS、手动粘贴链接；配对页面已全部列出。",
    "",
    "手机端：打开 Codex Mobile → 点“扫码”，扫描电脑端配对页面中的二维码；扫码不方便时复制上面的 codexremote:// 链接，在手机端点“粘贴链接”粘贴。",
    "",
    `启动来源：${source}。保持当前进程运行；连接期间电脑不能休眠。`,
  ]
    .filter((line, index, lines) => !(line === "" && lines[index - 1] === ""))
    .join("\n");
}

async function startPairing(options = {}) {
  if (session && session.child.exitCode === null) {
    return textResult(`配对已经在运行。\n\n${formatPairing(session.details, session.source)}`);
  }

  const network = options.network === "lan" ? "lan" : "tunnel";
  const launch = buildLaunch({
    network,
    workspace: typeof options.workspace === "string" ? options.workspace : undefined,
    open_dashboard: options.open_dashboard !== false,
  });

  return await new Promise((resolvePromise) => {
    const child = spawn(launch.command, launch.args, {
      cwd: launch.cwd,
      env: {
        ...process.env,
        BRIDGE_PAIR_UI: "1",
        ...(options.open_dashboard === false ? { BRIDGE_PAIR_NO_OPEN: "1" } : {}),
      },
      shell: launch.shell,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const tail = [];
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      resolvePromise(
        textResult(
          `配对启动超时。请确认 Node.js 22+ 可用，并在终端运行：\n\nnpx -y ${BRIDGE_REPOSITORY} pair --${network === "tunnel" ? "tunnel" : "remote"}\n\n最近输出：\n${tail.slice(-12).join("\n")}`,
          true,
        ),
      );
    }, 300_000);

    const ready = (details) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      session = {
        child,
        details,
        source: launch.source,
        startedAt: new Date().toISOString(),
      };
      child.once("exit", (code, signal) => {
        lastExit = {
          code,
          signal,
          at: new Date().toISOString(),
          source: launch.source,
        };
        if (session?.child === child) session = null;
      });
      resolvePromise(textResult(formatPairing(details, launch.source)));
    };

    const handleLine = (line) => {
      tail.push(line);
      if (tail.length > 30) tail.shift();
      const marker = "CODEX_MOBILE_PAIRING_JSON ";
      if (line.startsWith(marker)) {
        try {
          ready(JSON.parse(line.slice(marker.length)));
        } catch (error) {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            child.kill();
            resolvePromise(textResult(`无法解析配对结果：${error.message}`, true));
          }
        }
      }
    };
    if (child.stdout) createInterface({ input: child.stdout }).on("line", handleLine);
    if (child.stderr) createInterface({ input: child.stderr }).on("line", handleLine);

    child.once("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolvePromise(
        textResult(
          `无法启动配对进程：${error.message}\n\n可在终端手动运行：\nnpx -y ${BRIDGE_REPOSITORY} pair --${network === "tunnel" ? "tunnel" : "remote"}`,
          true,
        ),
      );
    });
    child.once("exit", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolvePromise(
        textResult(
          `配对进程在就绪前退出（code=${code ?? "null"}, signal=${signal ?? "none"}）。\n\n最近输出：\n${tail.slice(-18).join("\n") || "(无输出)"}\n\n手动运行：\nnpx -y ${BRIDGE_REPOSITORY} pair --${network === "tunnel" ? "tunnel" : "remote"}`,
          true,
        ),
      );
    });
  });
}

function statusResult() {
  if (session && session.child.exitCode === null) {
    return textResult(
      `配对运行中（自 ${session.startedAt}）。\n\n${formatPairing(session.details, session.source)}`,
    );
  }
  if (lastExit) {
    return textResult(
      `配对进程已停止（退出码 ${lastExit.code ?? "null"}，${lastExit.at}）。再次运行 pair_device 可重新启动。`,
    );
  }
  return textResult("当前没有运行中的 Codex Mobile 配对。调用 pair_device 可启动。");
}

function stopPairing() {
  if (!session || session.child.exitCode !== null) {
    session = null;
    return textResult("当前没有运行中的 Codex Mobile 配对。");
  }
  const child = session.child;
  session = null;
  child.kill();
  return textResult("Codex Mobile 配对已停止。手机现在无法继续连接这台电脑。");
}

async function callTool(name, args = {}) {
  switch (name) {
    case "pair_device":
      return await startPairing(args);
    case "pairing_status":
      return statusResult();
    case "stop_pairing":
      return stopPairing();
    default:
      return textResult(`未知工具：${name}`, true);
  }
}

function handleMessage(message) {
  if (!message || typeof message !== "object") return;
  const { id, method, params } = message;
  if (typeof method !== "string") return;
  if (method === "notifications/initialized") return;
  if (method === "initialize") {
    reply(id, {
      protocolVersion:
        typeof params?.protocolVersion === "string"
          ? params.protocolVersion
          : "2024-11-05",
      capabilities: { tools: {} },
  serverInfo: { name: "codex-mobile", version: "0.1.9" },
      instructions:
        "Use pair_device to start Codex Mobile pairing. The bridge stays running in the background until stop_pairing is called.",
    });
    return;
  }
  if (method === "ping") {
    reply(id, {});
    return;
  }
  if (method === "tools/list") {
    reply(id, { tools: TOOLS });
    return;
  }
  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments ?? {};
    if (typeof name !== "string") {
      fail(id, -32602, "tools/call requires a tool name");
      return;
    }
    void callTool(name, args)
      .then((result) => reply(id, result))
      .catch((error) =>
        reply(
          id,
          textResult(
            `配对工具出错：${error instanceof Error ? error.message : String(error)}`,
            true,
          ),
        ),
      );
    return;
  }
  if (method === "shutdown" || method === "exit") {
    stopPairing();
    if (method === "shutdown") reply(id, {});
    else process.exit(0);
    return;
  }
  if (id !== undefined) fail(id, -32601, `Method not found: ${method}`);
}

const reader = createInterface({ input: process.stdin, crlfDelay: Infinity });
reader.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handleMessage(JSON.parse(trimmed));
  } catch (error) {
    process.stderr.write(
      `[codex-mobile] invalid JSON-RPC message: ${
        error instanceof Error ? error.message : String(error)
      }\n`,
    );
  }
});

for (const event of ["SIGINT", "SIGTERM", "beforeExit", "exit"]) {
  process.once(event, () => {
    if (session?.child && session.child.exitCode === null) {
      session.child.kill();
    }
  });
}

process.stderr.write(`[codex-mobile] MCP server ready (${PLUGIN_ROOT})\n`);
