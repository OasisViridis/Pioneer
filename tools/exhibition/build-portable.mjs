#!/usr/bin/env node
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const portableDirectory = path.join(
  repositoryRoot,
  'apps',
  'desktop',
  'out-exhibition',
  'Pioneer Exhibition-win32-x64',
);
const executablePath = path.join(portableDirectory, 'PioneerExhibition.exe');

if (!existsSync(executablePath)) {
  console.error(
    `[exhibition:portable] 未找到便携包可执行文件：${path.relative(
      repositoryRoot,
      executablePath,
    )}`,
  );
  console.error(
    '[exhibition:portable] 请先运行 `pnpm exhibition:package` 完成展览构建打包，再重试。',
  );
  process.exit(1);
}

const crlf = (lines) => `${lines.join('\r\n')}\r\n`;

const launchScript = crlf([
  '@echo off',
  'chcp 65001 >nul',
  'setlocal',
  'cd /d "%~dp0"',
  'start "" "PioneerExhibition.exe"',
  'endlocal',
]);

const resetScript = crlf([
  '@echo off',
  'chcp 65001 >nul',
  'setlocal enabledelayedexpansion',
  'cd /d "%~dp0"',
  'echo Pioneer 展台工作区 - 重置数据',
  'echo.',
  'tasklist /FI "IMAGENAME eq PioneerExhibition.exe" | find /I "PioneerExhibition.exe" >nul',
  'if not errorlevel 1 (',
  '  echo 检测到演示程序正在运行，正在关闭...',
  '  taskkill /IM PioneerExhibition.exe /F >nul 2>nul',
  '  timeout /t 2 /nobreak >nul',
  ')',
  'set "DATA=%APPDATA%\\Pioneer Exhibition"',
  'if exist "%DATA%" (',
  '  for /f %%i in (\'powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"\') do set "STAMP=%%i"',
  '  echo 正在备份旧演示数据...',
  '  move "%DATA%" "%DATA%.backup-!STAMP!" >nul',
  '  echo 已备份到: %APPDATA%\\Pioneer Exhibition.backup-!STAMP!',
  ') else (',
  '  echo 未发现旧演示数据，无需清理。',
  ')',
  'echo.',
  'echo 已重置为初始状态，下次启动自动恢复预设任务。',
  'echo.',
  'pause',
  'endlocal',
]);

const guideText = `${[
  'Pioneer 展台使用说明',
  '================================',
  '',
  '一、如何启动',
  '1. 双击「启动 Pioneer 离线演示.bat」。',
  '2. 启动后，左下角提供「展台工作区」菜单，可用于调节输出节奏或重置数据。',
  '',
  '二、核心体验任务',
  '1. 为会话页新增一键导出 Markdown：就地授权写入、查看代码 Diff、预览并完成交付。',
  '2. 生成 M5-A 对比实验指标汇总与交付报告：读取实验数据，生成对比报表与图表并验收交付。',
  '3. 整理本月会议纪要与待办清单：在只读归档区汇总本月会议纪要，提炼决议与待办。',
  '',
  '三、常用快捷键',
  '- Ctrl+K：打开命令面板。',
  '- Ctrl+I：打开或收起检查器。',
  '- Ctrl+J：展开或收起受限终端。',
  '- Ctrl+B：收起或展开侧栏。',
  '- Alt+0：返回主页。',
  '- Ctrl+Shift+N：在新窗口打开当前线程。',
  '- Y / S / N：在确认提示中分别选择「允许本次 / 本会话允许 / 拒绝」。',
  '',
  '四、换人前重置',
  '1. 打开左下角「展台工作区」入口，点击「重置工作区状态…」。',
  '2. 或先关闭窗口，双击「重置演示数据.bat」。',
  '3. 看到「已重置为初始状态」后，下一位访客即可从干净数据开始。',
  '',
  '五、展台提示',
  '以上任务均可从主页输入框下方的快捷入口直接发起，也可在侧栏「进行中」列表打开查看。',
  '',
].join('\r\n')}\r\n`;

writeFileSync(
  path.join(portableDirectory, '启动 Pioneer 离线演示.bat'),
  launchScript,
  'utf8',
);
writeFileSync(
  path.join(portableDirectory, '重置演示数据.bat'),
  resetScript,
  'utf8',
);
writeFileSync(
  path.join(portableDirectory, '展台使用说明.txt'),
  `\ufeff${guideText}`,
  'utf8',
);

console.log(
  `[exhibition:portable] 已生成启动脚本、重置脚本与使用说明：${path.relative(
    repositoryRoot,
    portableDirectory,
  )}`,
);
