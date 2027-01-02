#!/usr/bin/env node
/**
 * Reproducible high-DPI academic figure renderer for Pioneer graduation thesis (Ch 4).
 *
 * Uses Playwright Chromium + the repository's offline NotoSansSC-Variable.woff2
 * embedded via base64 @font-face (100% offline, zero external network calls).
 *
 * Usage:
 *   node thesis/render_figures.mjs
 *
 * Note: unset ELECTRON_RUN_AS_NODE in PowerShell before running if launched from an Electron host.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(__dirname, 'assets');
const FONT_PATH = path.join(
  REPO_ROOT,
  'apps',
  'desktop',
  'src',
  'renderer',
  'assets',
  'fonts',
  'NotoSansSC-Variable.woff2',
);

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

if (!fs.existsSync(FONT_PATH)) {
  throw new Error(`Offline font missing: ${FONT_PATH}`);
}

const FONT_BASE64 = fs.readFileSync(FONT_PATH).toString('base64');

const BASE_CSS = `
@font-face {
  font-family: 'PioneerSans';
  src: url('data:font/woff2;base64,${FONT_BASE64}') format('woff2');
  font-weight: 100 900;
  font-style: normal;
  font-display: block;
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

:root {
  --bg: #ffffff;
  --paper: #f8f7f4;
  --paper-2: #f1f0eb;
  --ink: #1e2533;
  --ink-2: #3d4859;
  --muted: #5d6878;
  --line: #cbd2dc;
  --line-dark: #475569;

  --lilac: #b4a6bf;
  --lilac-bg: #f1ecf5;
  --lilac-ink: #3c2f4b;
  --lilac-border: #87759a;

  --teal-bg: #eaf5f4;
  --teal-border: #2c7874;
  --teal-ink: #184e4b;

  --slate-bg: #eef2f6;
  --slate-border: #4a5c72;
  --slate-ink: #1f2e40;

  --amber-bg: #fdf5e7;
  --amber-border: #b3741c;
  --amber-ink: #6e4409;

  --rose-bg: #fceeee;
  --rose-border: #a44040;
  --rose-ink: #6e2222;
}

html, body {
  width: 100%;
  height: 100%;
  background: var(--bg);
  color: var(--ink);
  font-family: 'PioneerSans', sans-serif;
  -webkit-font-smoothing: antialiased;
  overflow: hidden;
}

.mono {
  font-family: 'Cascadia Mono', 'Cascadia Code', 'Consolas', 'Courier New', monospace;
}

.canvas {
  width: 100%;
  height: 100%;
  padding: 20px 24px 18px;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.header-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1.5px solid var(--ink);
  padding-bottom: 8px;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.header-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
  letter-spacing: 0.2px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.seal-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 2px;
  background: var(--lilac);
  border: 1px solid var(--lilac-border);
}

.header-meta {
  font-size: 11px;
  color: var(--muted);
  font-weight: 500;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 3px;
  line-height: 1.2;
  white-space: nowrap;
}
.badge-lilac { background: var(--lilac-bg); color: var(--lilac-ink); border: 1px solid var(--lilac-border); }
.badge-teal { background: var(--teal-bg); color: var(--teal-ink); border: 1px solid var(--teal-border); }
.badge-amber { background: var(--amber-bg); color: var(--amber-ink); border: 1px solid var(--amber-border); }
.badge-rose { background: var(--rose-bg); color: var(--rose-ink); border: 1px solid var(--rose-border); }
.badge-slate { background: var(--slate-bg); color: var(--slate-ink); border: 1px solid var(--slate-border); }
.badge-dashed { background: #fff; color: var(--ink-2); border: 1px dashed var(--line-dark); }

.footer-legend {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
  padding-top: 7px;
  border-top: 1px solid var(--line);
  font-size: 10px;
  color: var(--muted);
  flex-shrink: 0;
}

.legend-items {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.swatch {
  width: 12px;
  height: 9px;
  border-radius: 2px;
  display: inline-block;
}
`;

function wrapPage(innerHtml, extraCss = '') {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
${BASE_CSS}
${extraCss}
</style>
</head>
<body>
${innerHtml}
</body>
</html>`;
}

/* -------------------------------------------------------------------------- */
/* Figure 4-1: Overall 4-Layer Architecture                                   */
/* -------------------------------------------------------------------------- */
function fig41Html() {
  const extraCss = `
    .layers {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0;
      min-height: 0;
    }
    .layer {
      background: var(--paper);
      border: 1.5px solid var(--line-dark);
      border-radius: 6px;
      padding: 10px 12px 11px;
      position: relative;
      display: grid;
      grid-template-columns: 150px 1fr;
      gap: 12px;
      align-items: stretch;
    }
    .layer-l1 { background: var(--lilac-bg); border-color: var(--lilac-border); }
    .layer-l2 { background: var(--slate-bg); border-color: var(--slate-border); }
    .layer-l3 { background: #fbfaf8; border-color: var(--ink-2); }
    .layer-l4 { background: var(--paper-2); border-color: var(--line-dark); }

    .layer-label {
      display: flex;
      flex-direction: column;
      justify-content: center;
      border-right: 1px solid rgba(30, 37, 51, 0.2);
      padding-right: 10px;
    }
    .layer-num {
      font-size: 10px;
      font-weight: 700;
      color: var(--muted);
      letter-spacing: 0.6px;
      margin-bottom: 2px;
    }
    .layer-name {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--ink);
      line-height: 1.3;
    }
    .layer-sub {
      font-size: 9.8px;
      color: var(--ink-2);
      margin-top: 3px;
      line-height: 1.3;
    }

    .layer-body {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 7px;
      min-width: 0;
    }
    .card {
      background: #ffffff;
      border: 1px solid var(--line-dark);
      border-radius: 4px;
      padding: 7px 10px;
    }
    .card-teal { border: 1.5px solid var(--teal-border); background: var(--teal-bg); }
    .card-amber { border: 1.5px dashed var(--amber-border); background: var(--amber-bg); }
    .card-lilac { border: 1.5px solid var(--lilac-border); background: #fff; }
    .card-slate { border: 1.2px solid var(--slate-border); background: #fff; }

    .card-title {
      font-size: 11.2px;
      font-weight: 700;
      color: var(--ink);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-bottom: 3px;
    }
    .card-desc {
      font-size: 10px;
      color: var(--ink-2);
      line-height: 1.42;
    }
    .grid-2 { display: grid; grid-template-columns: 1.18fr 0.9fr; gap: 10px; }
    .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .grid-l1 { display: grid; grid-template-columns: 1.32fr 0.92fr 0.62fr; gap: 9px; }
    .grid-l3 { display: grid; grid-template-columns: 1.58fr 1fr 0.88fr; gap: 9px; }

    .connector {
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      position: relative;
    }
    .conn-pill {
      background: #ffffff;
      border: 1px solid var(--line-dark);
      border-radius: 12px;
      padding: 2px 11px;
      font-size: 9.8px;
      font-weight: 600;
      color: var(--ink);
      display: inline-flex;
      align-items: center;
      gap: 6px;
      z-index: 2;
    }
    .conn-arrow {
      font-size: 12px;
      color: var(--ink);
      font-weight: 700;
      line-height: 1;
    }

    .chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .pkg-chip {
      background: #ffffff;
      border: 1px solid var(--line-dark);
      border-radius: 4px;
      padding: 5px 8px;
      font-size: 10px;
      color: var(--ink);
      line-height: 1.25;
    }
    .pkg-chip .mono {
      font-weight: 700;
      font-size: 9.8px;
      display: block;
    }
    .pkg-chip span {
      font-size: 9.2px;
      color: var(--muted);
    }
    .pkg-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 7px;
    }
    .track1-split {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 7px;
      margin-top: 4px;
    }
  `;

  const html = `
  <div class="canvas">
    <div class="header-bar">
      <div class="header-title">
        <span class="seal-dot"></span>
        <span>Pioneer 控制平面—多端客户端—三轨驱动四层解耦总体架构</span>
      </div>
      <div class="header-meta">依据 ADR-0001 / ADR-0003 / ADR-0004 / ADR-0005 · 基线 commit <span class="mono">31e45e1</span></div>
    </div>

    <div class="layers">
      <!-- Layer 1 -->
      <div class="layer layer-l1">
        <div class="layer-label">
          <div class="layer-num">LAYER 1</div>
          <div class="layer-name">客户端交互层</div>
          <div class="layer-sub">复用同一套<br/>V22 React <span class="mono">&lt;App /&gt;</span></div>
        </div>
        <div class="layer-body">
          <div class="grid-l1">
            <div class="card card-lilac">
              <div class="card-title">
                <span>Electron 瘦壳（<span class="mono">apps/desktop</span>）</span>
                <span class="badge badge-lilac">desktop</span>
              </div>
              <div class="card-desc">
                • <b>V22 React 工作台</b> + 72 项 DTCG Token 双主题（含 <span class="mono">forced-colors</span>）<br/>
                • <b><span class="mono">window.pioneerDesktop</span></b>：5 通道受源校验壳桥（<span class="mono">sandbox: true</span>）<br/>
                • <b><span class="mono">ServerSupervisor</span></b>：开发 <span class="mono">--bootstrap-fd 0</span> · 打包 <span class="mono">utilityProcess</span>（<span class="mono">RunAsNode: false</span>）
              </div>
            </div>
            <div class="card card-lilac">
              <div class="card-title">
                <span>同源 Web SPA（<span class="mono">apps/web</span>）</span>
                <span class="badge badge-slate">web</span>
              </div>
              <div class="card-desc">
                • <b><span class="mono">WebConnectShell</span></b>（Webpack 5 构建，复用 <span class="mono">&lt;App /&gt;</span>）<br/>
                • 通过 <span class="mono">#token=</span> 片段或配对码接入控制平面<br/>
                • 会话态存 <span class="mono">sessionStorage</span>（无原生文件/壳权限）
              </div>
            </div>
            <div class="card" style="border-style: dashed; background: #faf8fc; display:flex; flex-direction:column; justify-content:center;">
              <div class="card-title" style="margin-bottom:4px;">
                <span>编译期双构建隔离</span>
              </div>
              <div class="card-desc">
                ADR-0001 独立入口：<br/>
                • 工程构建 <span class="mono">out/</span><br/>
                • 展览构建 <span class="mono">out-exhibition/</span><br/>
                <span class="mono">exhibition:verify</span> 断言零泄漏
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="connector">
        <span class="conn-arrow">↕</span>
        <span class="conn-pill">
          <span class="mono">127.0.0.1</span> 鉴权 HTTP / RFC 8693 换票 / 单次 WS Ticket
          <span style="color:var(--muted);">|</span>
          <span class="mono">WS /ws?orchestrationProtocol=2</span>
          <span style="color:var(--muted);">|</span>
          打包态 <span class="mono">child.postMessage(Bootstrap)</span>
        </span>
        <span class="conn-arrow">↕</span>
      </div>

      <!-- Layer 2 -->
      <div class="layer layer-l2">
        <div class="layer-label">
          <div class="layer-num">LAYER 2</div>
          <div class="layer-name">宿主控制平面层</div>
          <div class="layer-sub"><span class="mono">@pioneer/server</span><br/>打包：<span class="mono">resources/server/</span><br/><span class="mono">bin.mjs</span>（Rolldown 1.2.7）</div>
        </div>
        <div class="layer-body">
          <div class="grid-3">
            <div class="card card-slate">
              <div class="card-title">
                <span>Effect 4.2.2 运行时</span>
                <span class="badge badge-slate">Layer</span>
              </div>
              <div class="card-desc">服务依赖注入、结构化并发、类型化错误通道与进程退出回收</div>
            </div>
            <div class="card card-slate">
              <div class="card-title">
                <span><span class="mono">node:sqlite</span> 事件溯源</span>
                <span class="badge badge-teal">statev2.sqlite</span>
              </div>
              <div class="card-desc">事件账本、幂等命令回执、运行态投影、迁移链与跨重启恢复</div>
            </div>
            <div class="card card-slate">
              <div class="card-title">
                <span>RFC 8693 鉴权与配对</span>
                <span class="badge badge-rose">401 拒绝</span>
              </div>
              <div class="card-desc">默认回环监听；<span class="mono">/oauth/token</span> 换票、单次 WS 票据、设备配对与吊销</div>
            </div>
            <div class="card card-slate">
              <div class="card-title">
                <span>WS RPC 与静态托管</span>
                <span class="badge badge-slate">同源托管</span>
              </div>
              <div class="card-desc">双向强类型 RPC、事件增量 PubSub 与 <span class="mono">client/</span>（<span class="mono">@pioneer/web</span>）托管</div>
            </div>
            <div class="card card-slate">
              <div class="card-title">
                <span>ConPTY / <span class="mono">node-pty</span> 终端</span>
                <span class="badge badge-teal">真实 PTY</span>
              </div>
              <div class="card-desc">交互式本机 Shell 会话，<span class="mono">cwd</span> 随当前线程工作树自动切换</div>
            </div>
            <div class="card card-slate">
              <div class="card-title">
                <span><span class="mono">VcsDriverRegistry</span></span>
                <span class="badge badge-teal">Git + jj</span>
              </div>
              <div class="card-desc">默认 Git 检查点/Worktree/Diff；仅已有 <span class="mono">.jj</span> 时启用受护 <span class="mono">GuardedJjVcsDriver</span></div>
            </div>
          </div>
        </div>
      </div>

      <div class="connector">
        <span class="conn-arrow">↕</span>
        <span class="conn-pill">
          统一 <span class="mono">AnyProviderDriver</span> 契约
          <span style="color:var(--muted);">|</span>
          环境变量白名单剥离（阻断令牌泄漏）
          <span style="color:var(--muted);">|</span>
          跨驱动 <span class="mono">ContextHandoffService</span>
        </span>
        <span class="conn-arrow">↕</span>
      </div>

      <!-- Layer 3 -->
      <div class="layer layer-l3">
        <div class="layer-label">
          <div class="layer-num">LAYER 3</div>
          <div class="layer-name">三轨智能体驱动层</div>
          <div class="layer-sub"><span class="mono">BUILT_IN_DRIVERS</span><br/>在线与库级严格分层</div>
        </div>
        <div class="layer-body">
          <div class="grid-l3">
            <div class="card" style="border-width: 1.4px; padding: 6px 8px;">
              <div class="card-title" style="margin-bottom:2px;">
                <span>轨道 1：内置客制化 Pi 轨（<span class="mono">@t3tools/provider-pi</span>）</span>
              </div>
              <div class="track1-split">
                <div class="card card-teal" style="padding:5px 7px;">
                  <div class="card-title" style="font-size:10.3px;">
                    <span>在线 <span class="mono">PiDriver</span></span>
                    <span class="badge badge-teal">LIVE</span>
                  </div>
                  <div class="card-desc" style="font-size:9.3px;">
                    外部 <span class="mono">pi</span> CLI <span class="mono">--mode rpc</span><br/>
                    <span class="mono">mcpInjection.ts</span> + <span class="mono">mcpExtension.ts</span><br/>
                    ADR-0005 Tier 1/2 事前审查
                  </div>
                </div>
                <div class="card card-amber" style="padding:5px 7px;">
                  <div class="card-title" style="font-size:10.3px;">
                    <span><span class="mono">./pioneer</span> 库模块</span>
                    <span class="badge badge-amber">LIB</span>
                  </div>
                  <div class="card-desc" style="font-size:9.3px;">
                    <b>库级契约验证</b>（未替换在线主循环）<br/>
                    三槽微内核 + <span class="mono">m5a/v1</span> 导出器<br/>
                    规则常量供在线 Tier 1 复用
                  </div>
                </div>
              </div>
            </div>

            <div class="card card-teal" style="background:#fff; border-width:1.4px;">
              <div class="card-title">
                <span>轨道 2：外部原生专用驱动</span>
                <span class="badge badge-teal">LIVE</span>
              </div>
              <div class="card-desc">
                • <b><span class="mono">CodexDriver</span></b>（Codex App Server 协议）<br/>
                • <b><span class="mono">ClaudeDriver</span></b>（<span class="mono">@anthropic-ai/claude-agent-sdk</span>）<br/>
                • BYOS 复用本机登录态，走各自原生权限适配（未统一挂载 <span class="mono">mcpExtension.ts</span>）
              </div>
            </div>

            <div class="card card-slate" style="border-width:1.4px;">
              <div class="card-title">
                <span>轨道 3：通用 ACP 协议驱动</span>
                <span class="badge badge-slate">LIVE</span>
              </div>
              <div class="card-desc">
                • <b><span class="mono">AcpRegistryDriver</span></b><br/>
                • 标准 ACP JSON-RPC 接入生态代理<br/>
                • 按协议能力声明优雅降级，无厂商特判
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="connector" style="height:20px;">
        <span class="conn-arrow" style="font-size:11px;">↓</span>
        <span class="conn-pill" style="padding:1px 10px; font-size:9.4px;">单向强类型包依赖（Monorepo Workspace · 18 包）</span>
        <span class="conn-arrow" style="font-size:11px;">↓</span>
      </div>

      <!-- Layer 4 -->
      <div class="layer layer-l4" style="padding: 8px 12px;">
        <div class="layer-label">
          <div class="layer-num">LAYER 4</div>
          <div class="layer-name">共享契约与<br/>基础设施层</div>
          <div class="layer-sub"><span class="mono">packages/*</span></div>
        </div>
        <div class="layer-body">
          <div class="pkg-grid">
            <div class="pkg-chip"><span class="mono">@t3tools/contracts</span><span>effect/Schema 协议契约</span></div>
            <div class="pkg-chip"><span class="mono">client-runtime</span><span>连接态与重连运行时</span></div>
            <div class="pkg-chip"><span class="mono">shared</span><span>nodeSqliteClient / PtyAdapter</span></div>
            <div class="pkg-chip"><span class="mono">provider-core</span><span>统一驱动与用量契约</span></div>
            <div class="pkg-chip"><span class="mono">effect-acp / codex</span><span>Effect 协议通讯封装</span></div>
            <div class="pkg-chip"><span class="mono">provider-acp(-reg)</span><span>ACP 客户端与注册表</span></div>
            <div class="pkg-chip"><span class="mono">source-control-*</span><span>源码控制定义与抽象</span></div>
            <div class="pkg-chip"><span class="mono">secret-provider-*</span><span>凭据与秘密源接口</span></div>
            <div class="pkg-chip"><span class="mono">tailscale</span><span>可选组网辅助模块</span></div>
            <div class="pkg-chip" style="border-style:dashed;"><span class="mono">apps/mobile</span><span>原生移动端占位（未开工）</span></div>
          </div>
        </div>
      </div>
    </div>

    <div class="footer-legend">
      <div class="legend-items">
        <span class="legend-item"><span class="swatch" style="background:var(--lilac-bg);border:1.5px solid var(--lilac-border);"></span>客户端与双端 UI 复用层</span>
        <span class="legend-item"><span class="swatch" style="background:var(--teal-bg);border:1.5px solid var(--teal-border);"></span>实线：在线已接线运行时（LIVE）</span>
        <span class="legend-item"><span class="swatch" style="background:var(--amber-bg);border:1.5px dashed var(--amber-border);"></span>虚线：库级契约验证模块（LIB，未替换主循环）</span>
        <span class="legend-item"><span class="swatch" style="background:#fff;border:1px dashed var(--line-dark);"></span>隔离 / 占位边界</span>
      </div>
      <span>控制平面底座裁剪适配自 T3 Code（MIT）</span>
    </div>
  </div>`;

  return wrapPage(html, extraCss);
}

/* -------------------------------------------------------------------------- */
/* Figure 4-2: V22 Modular Workbench Layout Schematic                         */
/* -------------------------------------------------------------------------- */
function fig42Html() {
  const extraCss = `
    .callout-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
      flex-shrink: 0;
    }
    .overlay-chip {
      flex: 1;
      background: var(--lilac-bg);
      border: 1px dashed var(--lilac-border);
      border-radius: 5px;
      padding: 5px 10px;
      font-size: 10px;
      color: var(--lilac-ink);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .overlay-chip b { font-weight: 700; color: var(--ink); }

    .win-shell {
      flex: 1;
      border: 2px solid var(--ink);
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      background: #fff;
      min-height: 0;
    }
    .win-topbar {
      height: 32px;
      background: var(--paper-2);
      border-bottom: 1px solid var(--line-dark);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 12px;
      font-size: 10.2px;
      color: var(--ink-2);
      flex-shrink: 0;
    }
    .win-dots { display: flex; gap: 5px; align-items: center; }
    .win-dot { width: 8px; height: 8px; border-radius: 50%; border: 1px solid var(--line-dark); background: #fff; }
    .win-body {
      flex: 1;
      display: grid;
      grid-template-columns: 222px 1fr 330px;
      min-height: 0;
    }

    /* Left Rail */
    .rail {
      background: var(--paper-2);
      border-right: 1.5px solid var(--line-dark);
      padding: 9px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      min-height: 0;
    }
    .rail-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10.6px;
      font-weight: 700;
      color: var(--ink);
    }
    .rail-search {
      background: #fff;
      border: 1px solid var(--line);
      border-radius: 4px;
      padding: 4px 7px;
      font-size: 9.6px;
      color: var(--muted);
    }
    .triage-tabs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 3px;
      background: #e7e5de;
      border-radius: 4px;
      padding: 2px;
      font-size: 9.2px;
      text-align: center;
      font-weight: 600;
    }
    .triage-tab { padding: 3px 0; border-radius: 3px; color: var(--ink-2); }
    .triage-tab.active { background: #fff; color: var(--ink); border: 1px solid var(--line); }
    .thread-item {
      background: #fff;
      border: 1px solid var(--line);
      border-radius: 4px;
      padding: 5px 7px;
      font-size: 9.5px;
      line-height: 1.3;
    }
    .thread-item.active {
      border: 1.5px solid var(--lilac-border);
      background: var(--lilac-bg);
    }
    .thread-item .t-title { font-weight: 700; color: var(--ink); display:flex; justify-content:space-between; }
    .thread-item .t-sub { font-size: 8.8px; color: var(--muted); margin-top: 2px; }
    .undo-bar {
      margin-top: auto;
      background: #fff;
      border: 1px dashed var(--line-dark);
      border-radius: 4px;
      padding: 4px 7px;
      font-size: 9.2px;
      color: var(--ink-2);
      display: flex;
      justify-content: space-between;
    }

    /* Center Column */
    .center-col {
      display: flex;
      flex-direction: column;
      min-height: 0;
      min-width: 0;
      border-right: 1.5px solid var(--line-dark);
      background: #fff;
    }
    .thread-header {
      height: 30px;
      border-bottom: 1px solid var(--line);
      background: var(--paper);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 10px;
      font-size: 9.6px;
      color: var(--ink-2);
      flex-shrink: 0;
    }
    .stream-area {
      flex: 1;
      padding: 10px 26px 8px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      position: relative;
      min-height: 0;
    }
    .col-guide {
      border: 1px dashed rgba(71, 85, 105, 0.25);
      border-top: none;
      border-bottom: none;
      padding: 4px 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      flex: 1;
      min-height: 0;
    }
    .msg-user {
      align-self: flex-end;
      background: var(--paper-2);
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 5px 9px;
      font-size: 9.6px;
      color: var(--ink);
      max-width: 78%;
    }
    .msg-bot {
      align-self: flex-start;
      background: #fff;
      border-left: 2.5px solid var(--lilac-border);
      padding: 3px 8px;
      font-size: 9.5px;
      color: var(--ink-2);
      max-width: 92%;
      line-height: 1.38;
    }
    .tool-row {
      font-size: 9px;
      color: var(--muted);
      background: var(--slate-bg);
      border: 1px solid var(--line);
      border-radius: 3px;
      padding: 3px 7px;
      display: flex;
      justify-content: space-between;
    }
    .perm-card {
      background: var(--amber-bg);
      border: 1.5px solid var(--amber-border);
      border-radius: 5px;
      padding: 6px 9px;
      font-size: 9.3px;
    }
    .perm-card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 700;
      color: var(--amber-ink);
      margin-bottom: 3px;
    }
    .perm-facts {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 2px 10px;
      font-size: 8.8px;
      color: var(--ink-2);
      margin-bottom: 5px;
    }
    .perm-actions {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .btn-mini {
      font-size: 9px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 3px;
      border: 1px solid var(--line-dark);
      background: #fff;
      color: var(--ink);
    }
    .btn-mini-ok {
      background: var(--ink);
      color: #fff;
      border-color: var(--ink);
    }

    /* Composer */
    .composer {
      border: 1.5px solid var(--ink);
      border-radius: 7px;
      background: var(--paper);
      padding: 6px 9px;
      margin-top: auto;
    }
    .comp-input {
      font-size: 9.4px;
      color: var(--muted);
      margin-bottom: 5px;
    }
    .comp-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      flex-wrap: wrap;
    }
    .comp-chip {
      background: #fff;
      border: 1px solid var(--line-dark);
      border-radius: 3px;
      padding: 1.5px 5px;
      font-size: 8.7px;
      font-weight: 600;
      color: var(--ink);
    }

    /* Bottom Terminal Drawer */
    .terminal-drawer {
      height: 112px;
      background: #1e2533;
      color: #e9edf3;
      border-top: 2px solid var(--ink);
      display: flex;
      flex-direction: column;
      flex-shrink: 0;
    }
    .term-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 10px;
      background: #141923;
      border-bottom: 1px solid #354154;
      font-size: 9.2px;
      color: #cbd5e1;
    }
    .term-body {
      padding: 6px 10px;
      font-size: 9.2px;
      line-height: 1.5;
      color: #f1f5f9;
    }

    /* Right Single Inspector */
    .inspector {
      background: var(--paper);
      display: flex;
      flex-direction: column;
      padding: 8px 9px;
      gap: 7px;
      min-height: 0;
    }
    .insp-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10.2px;
      font-weight: 700;
      color: var(--ink);
    }
    .insp-tabs {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 2px;
      background: var(--paper-2);
      border: 1px solid var(--line);
      border-radius: 4px;
      padding: 2px;
    }
    .insp-tab {
      text-align: center;
      font-size: 8.9px;
      padding: 4px 1px;
      border-radius: 3px;
      color: var(--ink-2);
      font-weight: 600;
    }
    .insp-tab.active {
      background: #fff;
      color: var(--ink);
      border: 1px solid var(--lilac-border);
    }
    .diff-box {
      background: #fff;
      border: 1px solid var(--line-dark);
      border-radius: 4px;
      padding: 6px 7px;
      font-size: 9px;
      line-height: 1.48;
    }
    .diff-file {
      font-weight: 700;
      color: var(--ink);
      border-bottom: 1px solid var(--line);
      padding-bottom: 3px;
      margin-bottom: 4px;
      display: flex;
      justify-content: space-between;
    }
    .d-add { background: var(--teal-bg); color: var(--teal-ink); padding: 0 4px; display:block; }
    .d-del { background: var(--rose-bg); color: var(--rose-ink); padding: 0 4px; display:block; }
    .d-ctx { color: var(--muted); padding: 0 4px; display:block; }

    .panel-desc-list {
      background: #fff;
      border: 1px solid var(--line);
      border-radius: 4px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 9px;
      color: var(--ink-2);
      margin-top: auto;
    }
    .panel-desc-list div { display: flex; gap: 6px; align-items: baseline; }
    .panel-desc-list b { color: var(--ink); min-width: 56px; font-weight: 700; }

    .dim-bar {
      display: grid;
      grid-template-columns: 222px 1fr 330px;
      gap: 0;
      margin-top: 6px;
      flex-shrink: 0;
    }
    .dim-cell {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 9.4px;
      font-weight: 600;
      color: var(--ink-2);
      position: relative;
      padding: 2px 8px;
      border-top: 1px solid var(--line-dark);
      margin: 0 4px;
    }
    .dim-cell::before, .dim-cell::after {
      content: '';
      position: absolute;
      top: -4px;
      width: 1px;
      height: 8px;
      background: var(--line-dark);
    }
    .dim-cell::before { left: 0; }
    .dim-cell::after { right: 0; }

    .invariants-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 7px;
      margin-top: 9px;
      flex-shrink: 0;
    }
    .inv-chip {
      background: var(--paper);
      border: 1px solid var(--line-dark);
      border-left: 3px solid var(--lilac-border);
      border-radius: 3px;
      padding: 4px 8px;
      font-size: 9.3px;
      color: var(--ink);
      line-height: 1.3;
    }
    .inv-chip b { color: var(--lilac-ink); }
  `;

  const html = `
  <div class="canvas">
    <div class="header-bar">
      <div class="header-title">
        <span class="seal-dot"></span>
        <span>Pioneer V22 模块化工作区布局与单一检查器架构示意图（1440×900 视口线框）</span>
      </div>
      <div class="header-meta">双端复用 React <span class="mono">&lt;App /&gt;</span> · 72 项 DTCG Token · 丁香灰紫印章 <span class="mono">#B4A6BF</span></div>
    </div>

    <div class="callout-strip">
      <div class="overlay-chip"><span><b>覆盖层 ①</b> · <span class="mono">Ctrl+K</span> 命令面板</span><span class="badge badge-lilac">全局检索 / 快捷动作</span></div>
      <div class="overlay-chip"><span><b>覆盖层 ②</b> · 收件箱通知浮层</span><span class="badge badge-lilac">待处理聚合 / 焦点回退</span></div>
      <div class="overlay-chip" style="flex:1.45;"><span><b>覆盖层 ③</b> · 极简设置页 <span class="mono">Alt+,</span>（6 类偏好 · 配对码生成）</span><span class="badge badge-dashed">已移除旧静态权限卡预览与只读锁</span></div>
    </div>

    <div class="win-shell">
      <div class="win-topbar">
        <div class="win-dots"><span class="win-dot"></span><span class="win-dot"></span><span class="win-dot"></span><span style="margin-left:8px;font-weight:700;color:var(--ink);">Pioneer</span><span>·</span><span>工程构建（Engineering Build）</span></div>
        <div style="display:flex;gap:8px;align-items:center;">
          <span class="badge badge-teal">WS 已连接</span>
          <span><span class="mono">Alt+0</span> 主页 · <span class="mono">Ctrl+B</span> 侧栏 · <span class="mono">Ctrl+J</span> 终端</span>
        </div>
      </div>

      <div class="win-body">
        <!-- Left Rail -->
        <div class="rail">
          <div class="rail-head">
            <span>工作区与分拣侧栏</span>
            <span class="badge badge-lilac">首页书封</span>
          </div>
          <div class="rail-search">⌕ 搜索线程或工作区...</div>
          <div class="triage-tabs">
            <div class="triage-tab active">进行中 3</div>
            <div class="triage-tab">已暂缓 1</div>
            <div class="triage-tab">已收尾 4</div>
          </div>
          <div class="thread-item active">
            <div class="t-title"><span>● 修复终端启动竞态</span><span class="badge badge-amber" style="font-size:8px;padding:1px 4px;">待裁决</span></div>
            <div class="t-sub">alpha-app · PiDriver · main</div>
          </div>
          <div class="thread-item">
            <div class="t-title"><span>核对打包安全熔丝</span><span style="color:var(--teal-ink);font-size:8.5px;">运行中</span></div>
            <div class="t-sub">alpha-app · CodexDriver</div>
          </div>
          <div class="thread-item">
            <div class="t-title"><span>预览 README 目录结构</span><span style="color:var(--muted);font-size:8.5px;">空闲</span></div>
            <div class="t-sub">beta-notes · ClaudeDriver</div>
          </div>
          <div class="thread-item" style="border-style:dashed;background:var(--paper);">
            <div class="t-title"><span>书封式工作区首页</span><span style="color:var(--lilac-ink);font-size:8.5px;">3:4 海报墙</span></div>
            <div class="t-sub">原生选目录新建工作区</div>
          </div>
          <div class="undo-bar">
            <span>已暂缓「旧分支对比」</span>
            <span style="font-weight:700;color:var(--ink);">撤回</span>
          </div>
        </div>

        <!-- Center + Bottom Terminal -->
        <div class="center-col">
          <div class="thread-header">
            <span><b>alpha-app</b> / 修复终端启动竞态 · <span class="mono">branch: main</span></span>
            <span style="display:flex;gap:6px;">
              <span class="badge badge-slate">分叉</span>
              <span class="badge badge-teal">终端 ▾</span>
            </span>
          </div>

          <div class="stream-area">
            <div class="col-guide">
              <div style="text-align:center;font-size:8.7px;color:var(--muted);margin-bottom:-2px;">←——— 760 px 居中阅读列（主对话流） ———→</div>
              <div class="msg-user">在底部终端启动后运行测试，确认是否存在竞争条件。</div>
              <div class="tool-row">
                <span>▸ 工具活动摘要（2 项）：read_file · search_in_files</span>
                <span class="mono">142 ms</span>
              </div>
              <div class="msg-bot">已定位 <span class="mono">TerminalDrawer.tsx</span> 启动期写入时序问题，准备执行命令校验：</div>

              <div class="perm-card">
                <div class="perm-card-head">
                  <span>[Auto-Review] 流内就地权限卡（按需触发，不抢焦点）</span>
                  <span class="mono" style="font-size:8.7px;">Tier 1 / Tier 2 Fail-Closed</span>
                </div>
                <div class="perm-facts">
                  <div><b>操作：</b>执行 Shell / 工具调用</div>
                  <div><b>范围：</b>当前工作区根目录</div>
                  <div><b>接收方：</b><span class="mono">PiDriver</span>（当前会话）</div>
                  <div><b>有效期：</b>仅本次调用（单次授权）</div>
                </div>
                <div class="perm-actions">
                  <span class="btn-mini btn-mini-ok">允许本次 (Y)</span>
                  <span class="btn-mini">拒绝 (N)</span>
                  <span style="font-size:8.7px;color:var(--muted);margin-left:auto;"><span class="mono">Esc</span> 暂缓 · 无会话级 S 键</span>
                </div>
              </div>

              <div class="composer">
                <div class="comp-input">悬浮输入器 · 输入任务，或使用 <span class="mono">/</span> 快捷命令、<span class="mono">@</span> 引用工作区路径...</div>
                <div class="comp-bar">
                  <div style="display:flex;gap:4px;flex-wrap:wrap;">
                    <span class="comp-chip"><span class="mono">/</span> 11 条命令</span>
                    <span class="comp-chip"><span class="mono">@</span> 路径引用</span>
                    <span class="comp-chip">模型菜单（按驱动分组）▾</span>
                    <span class="comp-chip" style="border-color:var(--lilac-border);background:var(--lilac-bg);">四档 Runtime Mode ▾</span>
                  </div>
                  <div style="display:flex;gap:4px;align-items:center;">
                    <span class="badge badge-slate">◐ 上下文环形计</span>
                    <span class="btn-mini btn-mini-ok">发送 / 停止</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="terminal-drawer">
            <div class="term-head">
              <span><b>底部真实 PTY 终端抽屉</b> · <span class="mono">ConPTY / node-pty</span> · <span class="mono">cwd=&lt;worktreePath&gt;</span></span>
              <span>默认高 <b>240 px</b>（拖拽 140–520 px） · <span class="mono">Ctrl+J</span> / <span class="mono">/终端</span></span>
            </div>
            <div class="term-body mono">
              <div style="color:#94a3b8;">$ echo PIONEER_DARK_OK</div>
              <div>PIONEER_DARK_OK</div>
              <div style="color:#94a3b8;">$ git status --short  <span style="color:#7dd3fc;"># 直连本机 Shell，无命令白名单拦截</span></div>
              <div>▌</div>
            </div>
          </div>
        </div>

        <!-- Right Inspector -->
        <div class="inspector">
          <div class="insp-head">
            <span>右侧单一检查器（5 面板切换）</span>
            <span class="badge badge-slate">最大化 / 收起</span>
          </div>
          <div class="insp-tabs">
            <div class="insp-tab">上下文</div>
            <div class="insp-tab active">改动 Diff</div>
            <div class="insp-tab">预览</div>
            <div class="insp-tab">运行日志</div>
            <div class="insp-tab">能力驱动</div>
          </div>

          <div class="diff-box mono">
            <div class="diff-file">
              <span>TerminalDrawer.tsx</span>
              <span style="font-size:8.4px;color:var(--muted);">行内 / 并排 · 隐藏测试</span>
            </div>
            <span class="d-ctx">@@ -108,5 +108,8 @@</span>
            <span class="d-del">- sendTerminalWrite(sessionId, data);</span>
            <span class="d-add">+ if (!ready) queue.push(data);</span>
            <span class="d-add">+ else sendTerminalWrite(sessionId, data);</span>
            <span class="d-ctx">  return () =&gt; flushPending();</span>
          </div>

          <div class="panel-desc-list">
            <div style="font-weight:700;color:var(--ink);border-bottom:1px solid var(--line);padding-bottom:2px;margin-bottom:1px;">5 面板数据来源与职责</div>
            <div><b>上下文</b><span>驱动/模型、占用条、Git 分支与 Token 用量</span></div>
            <div><b>改动 Diff</b><span>服务端 <span class="mono">getFullThreadDiff</span> 聚合差异</span></div>
            <div><b>预览</b><span><span class="mono">WorkspaceFilesPanel</span> 工作区文件预览</span></div>
            <div><b>运行日志</b><span>服务端工具活动时间/级别/内容三列</span></div>
            <div><b>能力驱动</b><span>已探测驱动、版本/登录态、技能与模式</span></div>
            <div style="display:block;margin-top:3px;padding-top:4px;border-top:1px dashed var(--line);color:var(--muted);font-size:8.7px;line-height:1.35;">
              窄视口自适应：<b>&lt; 560 px</b> 折叠降级为 Modal 临时展开；验收交付面板未接线。
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="dim-bar">
      <div class="dim-cell">左栏固定 284 px</div>
      <div class="dim-cell">主对话列 760 px（含悬浮输入器与底部终端抽屉）</div>
      <div class="dim-cell">右侧检查器 默认 440 px（可调 340–680 px）</div>
    </div>

    <div class="invariants-row">
      <div class="inv-chip"><b>不变量 ①</b> 仅用户动作改变布局<br/><span style="color:var(--muted);font-size:8.6px;">后台事件/权限请求仅更新徽标不抢焦点</span></div>
      <div class="inv-chip"><b>不变量 ②</b> 关闭标签 ≠ 删除数据<br/><span style="color:var(--muted);font-size:8.6px;">不销毁事件记录、不中止远端运行</span></div>
      <div class="inv-chip"><b>不变量 ③</b> 状态表达严禁猜测<br/><span style="color:var(--muted);font-size:8.6px;">显式区分空闲/运行/待审/停止/失败</span></div>
      <div class="inv-chip"><b>不变量 ④</b> 装饰元素无状态职责<br/><span style="color:var(--muted);font-size:8.6px;">插画与书封线稿仅作识别与静默陪伴</span></div>
    </div>
  </div>`;

  return wrapPage(html, extraCss);
}

/* -------------------------------------------------------------------------- */
/* Figure 4-3: Auth Handshake & Event-Sourced State Flow                      */
/* -------------------------------------------------------------------------- */
function fig43Html() {
  const extraCss = `
    .entry-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 10px;
      flex-shrink: 0;
    }
    .entry-card {
      border-radius: 5px;
      padding: 7px 10px;
      border: 1.4px solid var(--line-dark);
      background: #fff;
    }
    .entry-packaged { background: var(--lilac-bg); border-color: var(--lilac-border); }
    .entry-dev { background: var(--slate-bg); border-color: var(--slate-border); }
    .entry-web { background: var(--teal-bg); border-color: var(--teal-border); }
    .entry-title {
      font-size: 10.6px;
      font-weight: 700;
      color: var(--ink);
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 3px;
    }
    .entry-desc {
      font-size: 9.4px;
      color: var(--ink-2);
      line-height: 1.4;
    }

    .seq-box {
      flex: 1;
      border: 1.5px solid var(--line-dark);
      border-radius: 6px;
      background: var(--paper);
      padding: 10px 16px 8px;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .seq-headers {
      display: grid;
      grid-template-columns: 220px 1fr 240px;
      gap: 12px;
      align-items: center;
      margin-bottom: 6px;
      flex-shrink: 0;
    }
    .lane-head {
      background: #fff;
      border: 1.5px solid var(--ink);
      border-radius: 4px;
      padding: 5px 10px;
      text-align: center;
      font-size: 10.8px;
      font-weight: 700;
      color: var(--ink);
    }
    .lane-head small {
      display: block;
      font-size: 8.9px;
      font-weight: 500;
      color: var(--muted);
    }
    .seq-svg-wrap {
      flex: 1;
      min-height: 0;
      display: flex;
      align-items: stretch;
    }
    .seq-svg-wrap svg { width: 100%; height: 100%; display: block; }

    .persist-row {
      margin-top: 10px;
      display: grid;
      grid-template-columns: 1.65fr 0.78fr 0.92fr;
      gap: 10px;
      flex-shrink: 0;
    }
    .store-card {
      background: #fff;
      border: 1.4px solid var(--line-dark);
      border-radius: 5px;
      padding: 7px 10px;
    }
    .store-title {
      font-size: 10.4px;
      font-weight: 700;
      color: var(--ink);
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 3px;
    }
    .store-desc {
      font-size: 9.2px;
      color: var(--ink-2);
      line-height: 1.4;
    }
    .store-chips {
      display: grid;
      grid-template-columns: repeat(3, auto);
      justify-content: start;
      gap: 4px 6px;
      margin-top: 5px;
    }
    .store-chip {
      font-size: 8.7px;
      background: var(--paper-2);
      border: 1px solid var(--line);
      border-radius: 3px;
      padding: 1.5px 5px;
      color: var(--ink);
    }
  `;

  const html = `
  <div class="canvas">
    <div class="header-bar">
      <div class="header-title">
        <span class="seal-dot"></span>
        <span>桌面与 Web 客户端鉴权握手（RFC 8693）及分层事件溯源持久化流转图</span>
      </div>
      <div class="header-meta">默认回环 <span class="mono">127.0.0.1</span> · 未鉴权业务请求一律 <span class="mono">HTTP 401</span></div>
    </div>

    <div class="entry-row">
      <div class="entry-card entry-packaged">
        <div class="entry-title">
          <span>入口 A · 打包桌面端</span>
          <span class="badge badge-lilac">RunAsNode: false</span>
        </div>
        <div class="entry-desc mono" style="font-size:8.8px;">
          utilityProcess.fork(bin.mjs,<br/>
          &nbsp;&nbsp;['serve', '--bootstrap-parent-port'])<br/>
          <span style="font-family:'PioneerSans';">spawn 后执行</span> child.postMessage(Bootstrap)
        </div>
      </div>
      <div class="entry-card entry-dev">
        <div class="entry-title">
          <span>入口 B · 开发桌面端</span>
          <span class="badge badge-slate">pipe stdin</span>
        </div>
        <div class="entry-desc mono" style="font-size:8.8px;">
          spawn(node, [bin.ts, 'serve',<br/>
          &nbsp;&nbsp;'--bootstrap-fd', '0'])<br/>
          <span style="font-family:'PioneerSans';">stdin 写入引导 JSON（剥离</span> ELECTRON_RUN_AS_NODE<span style="font-family:'PioneerSans';">）</span>
        </div>
      </div>
      <div class="entry-card entry-web">
        <div class="entry-title">
          <span>入口 C · 同源浏览器 Web 端</span>
          <span class="badge badge-teal">配对接入</span>
        </div>
        <div class="entry-desc" style="font-size:9.1px;">
          URL <span class="mono">#token=</span> 片段或手动填入配对码<br/>
          由 <span class="mono">WebConnectShell</span> 发起换票<br/>
          会话态仅缓存于 <span class="mono">sessionStorage</span>
        </div>
      </div>
    </div>

    <div class="seq-box">
      <div class="seq-headers">
        <div class="lane-head">启动宿主 / 客户端入口<small><span class="mono">ServerSupervisor</span> · <span class="mono">PioneerServerClient</span></small></div>
        <div style="text-align:center;font-size:9.5px;font-weight:700;color:var(--muted);">两段式令牌交换与 WebSocket 鉴权序列</div>
        <div class="lane-head">独立控制平面（<span class="mono">@pioneer/server</span>）<small>默认仅监听 <span class="mono">127.0.0.1:&lt;port&gt;</span></small></div>
      </div>

      <div class="seq-svg-wrap">
        <svg viewBox="0 0 1120 356" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <marker id="arrDark" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#1e2533"/>
            </marker>
            <marker id="arrTeal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#2c7874"/>
            </marker>
            <marker id="arrRose" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#a44040"/>
            </marker>
          </defs>

          <!-- Lifelines -->
          <line x1="110" y1="6" x2="110" y2="350" stroke="#475569" stroke-width="2" stroke-dasharray="6 4"/>
          <line x1="1000" y1="6" x2="1000" y2="350" stroke="#475569" stroke-width="2" stroke-dasharray="6 4"/>

          <!-- Activation bars -->
          <rect x="103" y="18" width="14" height="318" rx="2" fill="#f1ecf5" stroke="#87759a" stroke-width="1.2"/>
          <rect x="993" y="18" width="14" height="318" rx="2" fill="#eaf5f4" stroke="#2c7874" stroke-width="1.2"/>

          <!-- Step 1 -->
          <circle cx="152" cy="38" r="11" fill="#1e2533"/>
          <text x="152" y="42" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700" font-family="PioneerSans">1</text>
          <line x1="118" y1="38" x2="990" y2="38" stroke="#1e2533" stroke-width="1.8" marker-end="url(#arrDark)"/>
          <rect x="260" y="19" width="600" height="24" rx="4" fill="#fff" stroke="#cbd2dc"/>
          <text x="560" y="34" text-anchor="middle" fill="#1e2533" font-size="10.8" font-weight="600" font-family="PioneerSans">单向移交 32 B 随机 bootstrapToken（parentPort / fd 0 / 配对码，不经 CLI 参数）</text>

          <!-- Step 2 -->
          <circle cx="152" cy="92" r="11" fill="#1e2533"/>
          <text x="152" y="96" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700" font-family="PioneerSans">2</text>
          <line x1="118" y1="86" x2="990" y2="86" stroke="#1e2533" stroke-width="1.6" marker-end="url(#arrDark)"/>
          <rect x="330" y="67" width="460" height="23" rx="4" fill="#fff" stroke="#cbd2dc"/>
          <text x="560" y="82" text-anchor="middle" fill="#1e2533" font-size="10.6" font-family="Cascadia Mono, Consolas, monospace">GET /.well-known/t3/environment  (就绪探活轮询)</text>
          <line x1="990" y1="106" x2="120" y2="106" stroke="#2c7874" stroke-width="1.4" stroke-dasharray="5 3" marker-end="url(#arrTeal)"/>
          <text x="560" y="121" text-anchor="middle" fill="#184e4b" font-size="10" font-weight="600" font-family="Cascadia Mono, Consolas, monospace">200 OK { environmentId }</text>

          <!-- Step 3 -->
          <circle cx="152" cy="158" r="11" fill="#1e2533"/>
          <text x="152" y="162" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700" font-family="PioneerSans">3</text>
          <line x1="118" y1="152" x2="990" y2="152" stroke="#1e2533" stroke-width="1.8" marker-end="url(#arrDark)"/>
          <rect x="255" y="133" width="610" height="23" rx="4" fill="#f1ecf5" stroke="#87759a"/>
          <text x="560" y="148" text-anchor="middle" fill="#3c2f4b" font-size="10.6" font-weight="600" font-family="Cascadia Mono, Consolas, monospace">POST /oauth/token  (RFC 8693 grant-type:token-exchange)</text>
          <line x1="990" y1="173" x2="120" y2="173" stroke="#2c7874" stroke-width="1.5" stroke-dasharray="5 3" marker-end="url(#arrTeal)"/>
          <text x="560" y="188" text-anchor="middle" fill="#184e4b" font-size="10" font-weight="600" font-family="PioneerSans">200 OK 返回短期 <tspan font-family="Cascadia Mono, Consolas, monospace">access_token</tspan>（未鉴权 HTTP 请求一律返回 <tspan fill="#6e2222" font-family="Cascadia Mono, Consolas, monospace">401 Unauthorized</tspan>）</text>

          <!-- Step 4 -->
          <circle cx="152" cy="224" r="11" fill="#1e2533"/>
          <text x="152" y="228" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700" font-family="PioneerSans">4</text>
          <line x1="118" y1="218" x2="990" y2="218" stroke="#1e2533" stroke-width="1.6" marker-end="url(#arrDark)"/>
          <rect x="295" y="199" width="530" height="23" rx="4" fill="#fff" stroke="#cbd2dc"/>
          <text x="560" y="214" text-anchor="middle" fill="#1e2533" font-size="10.5" font-family="Cascadia Mono, Consolas, monospace">POST /api/auth/websocket-ticket  [Authorization: Bearer ...]</text>
          <line x1="990" y1="238" x2="120" y2="238" stroke="#2c7874" stroke-width="1.4" stroke-dasharray="5 3" marker-end="url(#arrTeal)"/>
          <text x="560" y="253" text-anchor="middle" fill="#184e4b" font-size="10" font-weight="600" font-family="PioneerSans">200 OK 返回单次性 <tspan font-family="Cascadia Mono, Consolas, monospace">wsTicket</tspan>（replayMarkers 防重放）</text>

          <!-- Step 5 -->
          <circle cx="152" cy="288" r="11" fill="#2c7874"/>
          <text x="152" y="292" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700" font-family="PioneerSans">5</text>
          <line x1="120" y1="286" x2="990" y2="286" stroke="#2c7874" stroke-width="2.2" marker-start="url(#arrTeal)" marker-end="url(#arrTeal)"/>
          <rect x="240" y="266" width="640" height="24" rx="4" fill="#eaf5f4" stroke="#2c7874" stroke-width="1.2"/>
          <text x="560" y="282" text-anchor="middle" fill="#184e4b" font-size="10.6" font-weight="700" font-family="Cascadia Mono, Consolas, monospace">WS /ws?orchestrationProtocol=2&amp;wsTicket=...  (双向强类型 RPC)</text>

          <!-- Step 6 note -->
          <rect x="210" y="304" width="700" height="34" rx="4" fill="#fdf5e7" stroke="#b3741c" stroke-width="1.1"/>
          <text x="560" y="319" text-anchor="middle" fill="#6e4409" font-size="10.2" font-weight="700" font-family="PioneerSans">6 · 运行期：幂等写命令（commandId 去重） · 事件增量 PubSub 广播 · PTY / 检查点 Diff RPC</text>
          <text x="560" y="332" text-anchor="middle" fill="#6e4409" font-size="9.4" font-family="PioneerSans">控制面访问令牌与 T3_MCP_* 凭据在派生智能体子进程前剥离，绝不透传至外部 CLI</text>
        </svg>
      </div>
    </div>

    <div class="persist-row">
      <div class="store-card" style="border-color:var(--teal-border);background:var(--teal-bg);">
        <div class="store-title">
          <span>权威服务端存储：<span class="mono">statev2.sqlite</span></span>
          <span class="badge badge-teal">node:sqlite</span>
        </div>
        <div class="store-desc">事务级事件溯源与跨重启完整恢复（随 <span class="mono">server/</span> 数据目录持久化）</div>
        <div class="store-chips mono">
          <span class="store-chip">OrchestrationEventStore</span>
          <span class="store-chip">CommandReceipts</span>
          <span class="store-chip">ProviderSessionRuntime</span>
          <span class="store-chip">AuthPairingLinks</span>
          <span class="store-chip">AuthSessions</span>
          <span class="store-chip">AuthConnectDevices</span>
        </div>
      </div>

      <div class="store-card" style="border-color:var(--lilac-border);background:var(--lilac-bg);">
        <div class="store-title">
          <span>桌面冷启动偏好</span>
          <span class="badge badge-lilac">主进程</span>
        </div>
        <div class="store-desc">
          <span class="mono" style="font-size:8.9px;font-weight:700;">userData/pioneer-theme.json</span><br/>
          仅持久化深/浅色主题选项，供原生窗口首帧底色注入，消除冷启动浅色闪屏。
        </div>
      </div>

      <div class="store-card">
        <div class="store-title">
          <span>渲染层 UI 偏好</span>
          <span class="badge badge-slate">localStorage</span>
        </div>
        <div class="store-desc">
          <span class="mono" style="font-size:8.6px;">pioneer.v22.ui-state.v1 / preferences.v1</span><br/>
          打开标签、MRU、Dock 布局与草稿；<b>已移除只读工作区锁状态</b>，权限由 Runtime Mode 统一控制。
        </div>
      </div>
    </div>

    <div class="footer-legend">
      <div class="legend-items">
        <span class="legend-item"><span class="swatch" style="background:var(--lilac-bg);border:1.5px solid var(--lilac-border);"></span>打包态 <span class="mono">utilityProcess</span> 引导通道（零外部 <span class="mono">node.exe</span>）</span>
        <span class="legend-item"><span class="swatch" style="background:var(--teal-bg);border:1.5px solid var(--teal-border);"></span>鉴权 WS 通道与 SQLite 事件溯源</span>
        <span class="legend-item"><span class="swatch" style="background:var(--amber-bg);border:1px solid var(--amber-border);"></span>运行期幂等与凭据剥离边界</span>
      </div>
      <span>退出阶段 <span class="mono">ServerSupervisor.stop()</span> 清理进程树，防止 SQLite 锁竞争</span>
    </div>
  </div>`;

  return wrapPage(html, extraCss);
}

/* -------------------------------------------------------------------------- */
/* Figure 4-4: ADR-0005 Pre-Tool Auto-Review State Machine                    */
/* -------------------------------------------------------------------------- */
function fig44Html() {
  const extraCss = `
    .flow-wrap {
      flex: 1;
      min-height: 0;
      border: 1.5px solid var(--line-dark);
      border-radius: 6px;
      background: var(--paper);
      padding: 8px 10px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .flow-wrap svg {
      width: 100%;
      height: 100%;
      display: block;
    }
  `;

  const html = `
  <div class="canvas">
    <div class="header-bar">
      <div class="header-title">
        <span class="seal-dot"></span>
        <span>ADR-0005 在线 Pi <span class="mono">Pre-Tool Auto-Review</span> 两级判定状态机</span>
      </div>
      <div class="header-meta">源码：<span class="mono">packages/provider-pi/src/server/mcpExtension.ts</span> + <span class="mono">mcpInjection.ts</span></div>
    </div>

    <div class="flow-wrap">
      <svg viewBox="0 0 1120 596" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="aInk" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#1e2533"/>
          </marker>
          <marker id="aTeal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#2c7874"/>
          </marker>
          <marker id="aRose" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#a44040"/>
          </marker>
          <marker id="aAmber" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#b3741c"/>
          </marker>
        </defs>

        <!-- ENTRY NODE -->
        <rect x="150" y="14" width="820" height="58" rx="8" fill="#f1ecf5" stroke="#87759a" stroke-width="2"/>
        <text x="560" y="37" text-anchor="middle" fill="#1e2533" font-size="13.5" font-weight="700" font-family="Cascadia Mono, Consolas, monospace">入口：pi.on("tool_call", event, ctx)</text>
        <text x="560" y="57" text-anchor="middle" fill="#3c2f4b" font-size="10.8" font-family="PioneerSans">mcpInjection.ts 已剥离控制面令牌与 T3_MCP_* 凭据；缺失 T3_PI_RUNTIME_MODE → Fail-Closed 默认 approval-required</text>

        <!-- Entry -> Tier 1 -->
        <line x1="560" y1="72" x2="560" y2="98" stroke="#1e2533" stroke-width="2" marker-end="url(#aInk)"/>

        <!-- TIER 1 GUARD -->
        <rect x="210" y="100" width="700" height="72" rx="8" fill="#fceeee" stroke="#a44040" stroke-width="2"/>
        <rect x="224" y="110" width="128" height="20" rx="3" fill="#a44040"/>
        <text x="288" y="124" text-anchor="middle" fill="#fff" font-size="10.2" font-weight="700" font-family="PioneerSans">Tier 1 确定性守卫</text>
        <text x="366" y="125" fill="#6e2222" font-size="12.2" font-weight="700" font-family="PioneerSans">全运行模式先行拦截（包含 full-access，无法被提示词注入绕过）</text>
        <text x="560" y="150" text-anchor="middle" fill="#1e2533" font-size="11" font-family="PioneerSans">敏感文件名/路径（.env、私钥等）  ·  realpath 符号链接工作区越界检查  ·  高危命令正则集合</text>
        <text x="560" y="165" text-anchor="middle" fill="#6e2222" font-size="9.5" font-family="Cascadia Mono, Consolas, monospace">autoReviewFlagReason(toolName, input, ctx.cwd)</text>

        <!-- Tier 1 HIT -> Right bypass line to Confirm Card -->
        <path d="M 910 136 L 1068 136 L 1068 465 L 775 465" fill="none" stroke="#a44040" stroke-width="2.2" marker-end="url(#aRose)"/>
        <rect x="926" y="114" width="118" height="20" rx="4" fill="#fceeee" stroke="#a44040"/>
        <text x="985" y="128" text-anchor="middle" fill="#6e2222" font-size="10.2" font-weight="700" font-family="PioneerSans">命中高危规则</text>
        <rect x="1039" y="218" width="22" height="162" rx="4" fill="#fbfaf8" stroke="#a44040" stroke-width="0.9"/>
        <text x="1050" y="299" text-anchor="middle" fill="#6e2222" font-size="10" font-weight="700" font-family="PioneerSans" transform="rotate(90 1050 299)">直转 [Auto-Review] 权限卡</text>

        <!-- Tier 1 CLEAN -> Router -->
        <line x1="560" y1="172" x2="560" y2="206" stroke="#1e2533" stroke-width="2" marker-end="url(#aInk)"/>
        <rect x="572" y="177" width="84" height="20" rx="3" fill="#fff" stroke="#cbd2dc"/>
        <text x="614" y="191" text-anchor="middle" fill="#184e4b" font-size="10.2" font-weight="700" font-family="PioneerSans">未命中 ✓</text>

        <!-- ROUTER BAR -->
        <rect x="74" y="208" width="912" height="32" rx="5" fill="#eef2f6" stroke="#4a5c72" stroke-width="1.6"/>
        <text x="530" y="229" text-anchor="middle" fill="#1e2533" font-size="11.8" font-weight="700" font-family="PioneerSans">按会话 <tspan font-family="Cascadia Mono, Consolas, monospace">RuntimeMode</tspan> 与工具只读属性分流（5 条互斥路径）</text>

        <!-- 5 Vertical stems from router -->
        <line x1="142" y1="240" x2="142" y2="274" stroke="#2c7874" stroke-width="1.7" marker-end="url(#aTeal)"/>
        <line x1="308" y1="240" x2="308" y2="274" stroke="#2c7874" stroke-width="1.7" marker-end="url(#aTeal)"/>
        <line x1="484" y1="240" x2="484" y2="274" stroke="#2c7874" stroke-width="1.7" marker-end="url(#aTeal)"/>
        <line x1="658" y1="240" x2="658" y2="274" stroke="#b3741c" stroke-width="1.7" marker-end="url(#aAmber)"/>
        <line x1="858" y1="240" x2="858" y2="274" stroke="#b3741c" stroke-width="2" marker-end="url(#aAmber)"/>

        <!-- Branch 1: full-access -->
        <rect x="64" y="276" width="156" height="62" rx="6" fill="#eaf5f4" stroke="#2c7874" stroke-width="1.5"/>
        <text x="142" y="299" text-anchor="middle" fill="#184e4b" font-size="11.4" font-weight="700" font-family="Cascadia Mono, Consolas, monospace">full-access</text>
        <text x="142" y="316" text-anchor="middle" fill="#184e4b" font-size="9.8" font-family="PioneerSans">默认档位 · 其余放行</text>
        <text x="142" y="330" text-anchor="middle" fill="#5d6878" font-size="8.9" font-family="PioneerSans">（Tier 1 仍强制生效）</text>

        <!-- Branch 2: read-only -->
        <rect x="230" y="276" width="156" height="62" rx="6" fill="#eaf5f4" stroke="#2c7874" stroke-width="1.5"/>
        <text x="308" y="299" text-anchor="middle" fill="#184e4b" font-size="11" font-weight="700" font-family="PioneerSans">只读工具（全模式）</text>
        <text x="308" y="316" text-anchor="middle" fill="#184e4b" font-size="9.8" font-family="PioneerSans">内置只读工具 / 只读 MCP</text>
        <text x="308" y="330" text-anchor="middle" fill="#5d6878" font-size="8.9" font-family="PioneerSans">无副作用，直接放行</text>

        <!-- Branch 3: auto-accept-edits -->
        <rect x="398" y="276" width="172" height="62" rx="6" fill="#eaf5f4" stroke="#2c7874" stroke-width="1.5"/>
        <text x="484" y="297" text-anchor="middle" fill="#184e4b" font-size="10.4" font-weight="700" font-family="Cascadia Mono, Consolas, monospace">auto-accept-edits</text>
        <text x="484" y="314" text-anchor="middle" fill="#184e4b" font-size="9.6" font-family="PioneerSans">工作区内合法文件编辑放行</text>
        <text x="484" y="329" text-anchor="middle" fill="#6e4409" font-size="8.8" font-family="PioneerSans">命令/越界编辑 → 转权限卡</text>

        <!-- Branch 4: approval-required -->
        <rect x="582" y="276" width="152" height="62" rx="6" fill="#fdf5e7" stroke="#b3741c" stroke-width="1.5"/>
        <text x="658" y="297" text-anchor="middle" fill="#6e4409" font-size="10.4" font-weight="700" font-family="Cascadia Mono, Consolas, monospace">approval-required</text>
        <text x="658" y="314" text-anchor="middle" fill="#6e4409" font-size="9.8" font-family="PioneerSans">逐次询问模式</text>
        <text x="658" y="329" text-anchor="middle" fill="#6e4409" font-size="8.9" font-family="PioneerSans">非只读调用一律人工裁决</text>

        <!-- Branch 5: auto -> Tier 2 Judge -->
        <rect x="748" y="276" width="222" height="98" rx="6" fill="#fdf5e7" stroke="#b3741c" stroke-width="2"/>
        <rect x="760" y="285" width="96" height="18" rx="3" fill="#b3741c"/>
        <text x="808" y="298" text-anchor="middle" fill="#fff" font-size="9.6" font-weight="700" font-family="PioneerSans">Tier 2 独立裁判</text>
        <text x="866" y="298" fill="#6e4409" font-size="10.4" font-weight="700" font-family="Cascadia Mono, Consolas, monospace">mode = "auto"</text>
        <text x="859" y="319" text-anchor="middle" fill="#1e2533" font-size="9.5" font-family="Cascadia Mono, Consolas, monospace">POST PIONEER_AUTO_REVIEW_JUDGE_URL</text>
        <text x="859" y="335" text-anchor="middle" fill="#6e4409" font-size="9.5" font-weight="600" font-family="PioneerSans">AbortSignal.timeout(3000) 硬超时</text>
        <text x="859" y="352" text-anchor="middle" fill="#5d6878" font-size="8.9" font-family="PioneerSans">可选 Bearer 凭据，异常一律 Fail-Closed</text>
        <text x="859" y="366" text-anchor="middle" fill="#6e4409" font-size="8.8" font-family="PioneerSans">evaluateAutoReviewJudge()</text>

        <!-- Auto-allow collector arrows -->
        <path d="M 142 338 L 142 396" fill="none" stroke="#2c7874" stroke-width="1.6"/>
        <path d="M 308 338 L 308 396" fill="none" stroke="#2c7874" stroke-width="1.6"/>
        <path d="M 484 338 L 484 396" fill="none" stroke="#2c7874" stroke-width="1.6"/>
        <!-- Horizontal bus for Allow -->
        <path d="M 142 396 L 786 396" fill="none" stroke="#2c7874" stroke-width="1.8"/>
        <!-- Tier 2 LOW risk -> Allow bus -->
        <path d="M 786 374 L 786 396" fill="none" stroke="#2c7874" stroke-width="1.8"/>
        <rect x="690" y="387" width="88" height="18" rx="3" fill="#eaf5f4" stroke="#2c7874"/>
        <text x="734" y="400" text-anchor="middle" fill="#184e4b" font-size="9" font-weight="700" font-family="Cascadia Mono, Consolas, monospace">risk==="low"</text>
        <!-- Allow bus -> ALLOW BOX -->
        <line x1="255" y1="396" x2="255" y2="432" stroke="#2c7874" stroke-width="2.2" marker-end="url(#aTeal)"/>

        <!-- approval-required -> Confirm card -->
        <path d="M 658 338 L 658 432" fill="none" stroke="#b3741c" stroke-width="1.8" marker-end="url(#aAmber)"/>
        <!-- auto-accept-edits non-edit/outside -> Confirm card -->
        <path d="M 552 338 L 552 362 L 642 362 L 642 432" fill="none" stroke="#b3741c" stroke-width="1.2" stroke-dasharray="4 3" marker-end="url(#aAmber)"/>

        <!-- Tier 2 Fail-Closed -> Confirm card -->
        <path d="M 920 374 L 920 452 L 775 452" fill="none" stroke="#a44040" stroke-width="2" marker-end="url(#aRose)"/>
        <rect x="822" y="424" width="174" height="22" rx="4" fill="#fceeee" stroke="#a44040"/>
        <text x="909" y="439" text-anchor="middle" fill="#6e2222" font-size="9.4" font-weight="700" font-family="PioneerSans">超时/异常/高风险/未配置 (Fail-Closed)</text>

        <!-- TERMINAL NODE 1: ALLOW -->
        <rect x="92" y="434" width="326" height="62" rx="7" fill="#eaf5f4" stroke="#2c7874" stroke-width="2.2"/>
        <text x="255" y="460" text-anchor="middle" fill="#184e4b" font-size="13.5" font-weight="700" font-family="PioneerSans">✓ 放行执行工具调用（Allow）</text>
        <text x="255" y="481" text-anchor="middle" fill="#1e2533" font-size="10" font-family="PioneerSans">返回 undefined，继续交由外部 Pi 运行时执行</text>

        <!-- CONFIRM CARD NODE -->
        <rect x="466" y="434" width="308" height="62" rx="7" fill="#fdf5e7" stroke="#b3741c" stroke-width="2.2"/>
        <text x="620" y="458" text-anchor="middle" fill="#6e4409" font-size="12.8" font-weight="700" font-family="PioneerSans">流内就地权限卡（<tspan font-family="Cascadia Mono, Consolas, monospace">ctx.ui.confirm</tspan>）</text>
        <text x="620" y="478" text-anchor="middle" fill="#1e2533" font-size="9.9" font-family="PioneerSans">展示 [Auto-Review] 原因与调用参数摘要</text>
        <text x="620" y="491" text-anchor="middle" fill="#5d6878" font-size="8.9" font-family="PioneerSans">单次工具调用有效期（无会话级 S 按钮）</text>

        <!-- Confirm -> Allow (Y) -->
        <line x1="466" y1="472" x2="420" y2="472" stroke="#2c7874" stroke-width="2" marker-end="url(#aTeal)"/>
        <rect x="424" y="448" width="38" height="17" rx="3" fill="#eaf5f4" stroke="#2c7874"/>
        <text x="443" y="460" text-anchor="middle" fill="#184e4b" font-size="9.2" font-weight="700" font-family="PioneerSans">允许 Y</text>

        <!-- Confirm -> Block (N / Esc) -->
        <line x1="620" y1="496" x2="620" y2="526" stroke="#a44040" stroke-width="2" marker-end="url(#aRose)"/>
        <rect x="630" y="501" width="90" height="18" rx="3" fill="#fceeee" stroke="#a44040"/>
        <text x="675" y="514" text-anchor="middle" fill="#6e2222" font-size="9.4" font-weight="700" font-family="PioneerSans">拒绝 N / Esc</text>

        <!-- TERMINAL NODE 2: BLOCK -->
        <rect x="466" y="528" width="308" height="54" rx="7" fill="#fceeee" stroke="#a44040" stroke-width="2"/>
        <text x="620" y="551" text-anchor="middle" fill="#6e2222" font-size="12.6" font-weight="700" font-family="PioneerSans">✕ 阻断工具调用（Block）</text>
        <text x="620" y="570" text-anchor="middle" fill="#6e2222" font-size="9.6" font-family="Cascadia Mono, Consolas, monospace">{ block: true, reason: "...declined in Pioneer." }</text>

        <!-- Scope Caveat Box -->
        <rect x="92" y="528" width="326" height="54" rx="5" fill="#fff" stroke="#475569" stroke-width="1.2" stroke-dasharray="5 3"/>
        <text x="106" y="546" fill="#1e2533" font-size="10" font-weight="700" font-family="PioneerSans">当前工程覆盖边界（ADR-0005）：</text>
        <text x="106" y="561" fill="#3d4859" font-size="9.1" font-family="PioneerSans">• 在线钩子仅随 PiDriver 注入；Codex / Claude 走原生适配</text>
        <text x="106" y="574" fill="#3d4859" font-size="9.1" font-family="PioneerSans">• 权限统一由 Runtime Mode 控制，无 UI-only 只读锁</text>

        <!-- Rule Source Note -->
        <rect x="812" y="528" width="276" height="54" rx="5" fill="#fff" stroke="#87759a" stroke-width="1.2" stroke-dasharray="5 3"/>
        <text x="826" y="546" fill="#3c2f4b" font-size="10" font-weight="700" font-family="PioneerSans">规则复用与可逆协同：</text>
        <text x="826" y="561" fill="#3d4859" font-size="9.1" font-family="PioneerSans">• Tier 1 规则复用 autoReview.ts 共享常量</text>
        <text x="826" y="574" fill="#3d4859" font-size="9.1" font-family="PioneerSans">• 配合 Git / GuardedJjVcsDriver 检查点可逆</text>
      </svg>
    </div>

    <div class="footer-legend">
      <div class="legend-items">
        <span class="legend-item"><span class="swatch" style="background:var(--rose-bg);border:1.5px solid var(--rose-border);"></span>确定性高危拦截 / 阻断</span>
        <span class="legend-item"><span class="swatch" style="background:var(--amber-bg);border:1.5px solid var(--amber-border);"></span>需裁判评估或人工确认（Fail-Closed）</span>
        <span class="legend-item"><span class="swatch" style="background:var(--teal-bg);border:1.5px solid var(--teal-border);"></span>放行路径</span>
      </div>
      <span>所有外部异常、超时与未配置均默认回退人类裁决，绝不静默放行</span>
    </div>
  </div>`;

  return wrapPage(html, extraCss);
}

const FIGURES = [
  {
    name: 'fig4-1-architecture.png',
    width: 1200,
    height: 760,
    render: fig41Html,
  },
  {
    name: 'fig4-2-v22-workbench.png',
    width: 1200,
    height: 750,
    render: fig42Html,
  },
  {
    name: 'fig4-3-auth-and-state-flow.png',
    width: 1200,
    height: 740,
    render: fig43Html,
  },
  {
    name: 'fig4-4-autoreview-safety-gate.png',
    width: 1200,
    height: 760,
    render: fig44Html,
  },
];

async function launchBrowser() {
  const attempts = [
    () => chromium.launch({ headless: true }),
    () => chromium.launch({ headless: true, channel: 'chrome' }),
    () => chromium.launch({ headless: true, channel: 'msedge' }),
  ];
  let lastError;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();

    for (const fig of FIGURES) {
      await page.setViewportSize({ width: fig.width, height: fig.height });
      await page.setContent(fig.render(), { waitUntil: 'load' });
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const outPath = path.join(OUT_DIR, fig.name);
      await page.screenshot({ path: outPath, type: 'png', fullPage: false });
      const size = fs.statSync(outPath).size;
      console.log(
        `[render_figures] wrote ${fig.name} (${String(fig.width * 2)}x${String(fig.height * 2)} px, ${String(Math.round(size / 1024))} KiB)`,
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('[render_figures] failed:', err);
  process.exit(1);
});
