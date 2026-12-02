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
  'echo Pioneer 离线演示 - 重置演示数据',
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
  'echo 已重置为干净初始演示状态，下次启动自动恢复 3 套高光剧本。',
  'echo.',
  'pause',
  'endlocal',
]);

const guideText = `${[
  'Pioneer 离线演示 · 展台使用说明',
  '================================',
  '',
  '一、如何启动',
  '1. 双击「启动 Pioneer 离线演示.bat」。',
  '2. 等待演示窗口出现，界面左上角会显示「离线演示模式」角标。',
  '',
  '二、3 套高光剧本',
  '1. 运行边界：演示离线受控运行与停止，不联网、不调用真实模型。',
  '2. 观测站摘要：演示只读工作区浏览与资料整理。',
  '3. 档案馆开场：演示第二个空白工作区的开场文案。',
  '',
  '三、常用快捷键',
  '- Ctrl+K：打开命令面板。',
  '- Alt+1 ~ Alt+4：在主要分栏/标签之间切换。',
  '- Y / S / N：在确认提示中分别选择「同意 / 保存 / 拒绝」。',
  '',
  '四、换人前重置',
  '1. 先关闭演示窗口，确认程序已退出。',
  '2. 双击「重置演示数据.bat」。',
  '3. 看到「已重置为干净初始演示状态」后，下一位观众即可从干净数据开始。',
  '',
  '五、说明',
  '所有内容均为本机虚构数据，不联网、不调用真实模型，也不会读取任何个人文件。',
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
