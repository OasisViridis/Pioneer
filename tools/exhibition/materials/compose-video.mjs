#!/usr/bin/env node
/**
 * Compose the M3 exhibition video.
 *
 * 1. Render an offline 1920x1080 title card, six chapter cards and an ending
 *    card with Playwright. The repository WOFF2 fonts are embedded as data URIs,
 *    so rendering never touches the network.
 * 2. Encode the six real-machine CDP screencast acts captured by
 *    `record-demo.mjs`.
 * 3. Generate `docs/exhibition/assets/captions.ass` from the measured clip
 *    durations, then burn it into a single 1920x1080/30fps H.264 video with no
 *    audio stream.
 * 4. Verify with ffprobe and export eight representative keyframes.
 *
 * No spoken narration, no voice track, no local absolute path in deliverables.
 */

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import { chromium } from '@playwright/test';

const repositoryRoot = process.cwd();
const assetsDirectory = path.join(
  repositoryRoot,
  'docs',
  'exhibition',
  'assets',
);
const videoDirectory = path.join(repositoryRoot, 'docs', 'exhibition', 'video');
const finalVideoPath = path.join(videoDirectory, 'Pioneer-展览演示-1080p.mp4');
const framesRoot = path.join(repositoryRoot, 'tmp', 'demo-frames');
const clipsRoot = path.join(repositoryRoot, 'tmp', 'video-clips');
const cardsRoot = path.join(repositoryRoot, 'tmp', 'video-cards');
const keyframesRoot = path.join(repositoryRoot, 'tmp', 'video-keyframes');
const captionsPath = path.join(assetsDirectory, 'captions.ass');

const viewport = { width: 1920, height: 1080 };
const frameRate = 30;
const maxVideoBytes = 15 * 1024 * 1024;
const reuseClips = process.env.PIONEER_REUSE_CLIPS === '1';

const sansFontPath = path.join(
  repositoryRoot,
  'apps',
  'desktop',
  'src',
  'renderer',
  'assets',
  'fonts',
  'NotoSansSC-Variable.woff2',
);
const serifFontPath = path.join(
  repositoryRoot,
  'apps',
  'desktop',
  'src',
  'renderer',
  'assets',
  'fonts',
  'NotoSerifSC-Variable.woff2',
);

const delay = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    throw new Error(
      `${command} exited with ${String(result.status ?? 'unknown')}`,
    );
  }
};

const probeJson = (args) => {
  const result = spawnSync('ffprobe', args, { encoding: 'utf-8' });
  if (result.status !== 0) {
    throw new Error(`ffprobe failed: ${result.stderr}`);
  }
  return JSON.parse(result.stdout);
};

const probeDuration = (file) => {
  const data = probeJson([
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'json',
    file,
  ]);
  return Number(data.format?.duration ?? 0);
};

const clipDefinitions = [
  {
    id: 'card-title',
    kind: 'card',
    duration: 3.0,
    card: {
      kicker: 'Pioneer · 毕业设计展览',
      index: '',
      title: 'Pioneer · 模块化智能体交互系统',
      subtitle: '全离线可交互桌面演示（非真实联网模型）',
      footer: '离线沙箱 · 零网络请求 · 可现场重置',
    },
  },
  {
    id: 'card-ch1',
    kind: 'card',
    duration: 2.8,
    card: {
      kicker: '第一幕 · 工作区首页',
      index: '01',
      title: '精装封面海报墙',
      subtitle: '四类工作区、此刻脉冲、统一搜索与置顶切换',
      footer: '第 1 幕 / 共 6 幕',
    },
  },
  { id: 'act1', kind: 'act', source: 'act1' },
  {
    id: 'card-ch2',
    kind: 'card',
    duration: 2.8,
    card: {
      kicker: '第二幕 · 就地授权',
      index: '02',
      title: '流式修复与工具时间线',
      subtitle: '权限卡透明可审，允许本次后实时推进至已应用',
      footer: '第 2 幕 / 共 6 幕',
    },
  },
  { id: 'act2', kind: 'act', source: 'act2' },
  {
    id: 'card-ch3',
    kind: 'card',
    duration: 2.8,
    card: {
      kicker: '第三幕 · 代码审阅',
      index: '03',
      title: '多文件 Diff 与深色日志',
      subtitle: 'Alt+2 审阅布局，逐文件浏览增删与工具结论',
      footer: '第 3 幕 / 共 6 幕',
    },
  },
  { id: 'act3', kind: 'act', source: 'act3' },
  {
    id: 'card-ch4',
    kind: 'card',
    duration: 2.8,
    card: {
      kicker: '第四幕 · 验收交付',
      index: '04',
      title: '自动核验与版本确认',
      subtitle: '自动验收逐项通过，人工复核后确认交付 v1',
      footer: '第 4 幕 / 共 6 幕',
    },
  },
  { id: 'act4', kind: 'act', source: 'act4' },
  {
    id: 'card-ch5',
    kind: 'card',
    duration: 2.8,
    card: {
      kicker: '第五幕 · 实验报表',
      index: '05',
      title: '对比指标与执行日志',
      subtitle: 'M5-A 表格、柱状对比与深色日志同屏可读',
      footer: '第 5 幕 / 共 6 幕',
    },
  },
  { id: 'act5', kind: 'act', source: 'act5' },
  {
    id: 'card-ch6',
    kind: 'card',
    duration: 2.8,
    card: {
      kicker: '第六幕 · 只读边界',
      index: '06',
      title: '受限终端与全局交互',
      subtitle: '只读拦截、能力授权、命令面板、收件箱与桌宠',
      footer: '第 6 幕 / 共 6 幕',
    },
  },
  { id: 'act6', kind: 'act', source: 'act6' },
  {
    id: 'card-ending',
    kind: 'card',
    duration: 3.0,
    card: {
      kicker: 'Pioneer v5 · 展览演示',
      index: '',
      title: '离线演示 · 到此结束',
      subtitle: '全离线可交互桌面演示（非真实联网模型）',
      footer: '现场可一键重置，继续亲手体验',
    },
  },
];

const captionLines = {
  act1: [
    '封面海报墙：四类工作区与「此刻」脉冲',
    '统一搜索、置顶切换与只读标记一目了然',
  ],
  act2: [
    '就地权限卡：操作、目标、范围与有效期透明',
    '允许本次后开始流式修复，工具时间线实时推进',
  ],
  act3: [
    'Alt+2 进入代码审阅，多文件 Hunk Diff 增删可见',
    '深色日志同步记录每一步工具调用与结论',
  ],
  act4: [
    '自动验收逐项勾选通过，再确认人工复核',
    '确认交付 v1：已应用 ≠ 已验收，版本才落定',
  ],
  act5: [
    'M5-A 对比实验指标：表格与柱状对比同屏呈现',
    '深色执行日志标注离线示例数据口径',
  ],
  act6: [
    '只读工作区拦截写入，能力授权边界清晰',
    '受限终端执行 pnpm check，越界命令被安全拒绝',
    'Ctrl+K 命令面板、收件箱与 Hazel 桌宠全程可用',
  ],
};

const escapeAssText = (value) =>
  value.replaceAll('\\', '\\\\').replaceAll('{', '\\{').replaceAll('}', '\\}');

const formatAssTime = (seconds) => {
  const total = Math.max(0, seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  const centis = Math.round((total - Math.floor(total)) * 100);
  const safeCentis = centis === 100 ? 99 : centis;
  return `${String(hours)}:${String(minutes).padStart(2, '0')}:${String(
    secs,
  ).padStart(2, '0')}.${String(safeCentis).padStart(2, '0')}`;
};

const buildCardHtml = (card, fonts) => {
  const isTitle = card.index === '';
  const indexBlock = isTitle
    ? `<span class="brand-mark" aria-hidden="true"></span>`
    : `<span class="index">${card.index}</span>`;
  const titleSize = isTitle ? 112 : 96;
  const subtitleSize = isTitle ? 48 : 42;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
@font-face {
  font-family: 'Pioneer Serif';
  src: url(data:font/woff2;base64,${fonts.serif}) format('woff2');
  font-weight: 100 900;
  font-style: normal;
}
@font-face {
  font-family: 'Pioneer Sans';
  src: url(data:font/woff2;base64,${fonts.sans}) format('woff2');
  font-weight: 100 900;
  font-style: normal;
}
* { box-sizing: border-box; }
html, body { margin: 0; width: 1920px; height: 1080px; overflow: hidden; }
body { background: #F6F5F1; color: #333C50; font-family: 'Pioneer Sans', 'Noto Sans SC', sans-serif; }
.page {
  position: relative;
  width: 1920px;
  height: 1080px;
  padding: 132px 168px 118px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.page::before {
  content: '';
  position: absolute;
  inset: 60px;
  border: 1.5px solid rgba(51, 60, 80, 0.16);
  pointer-events: none;
}
.page::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 14px;
  height: 100%;
  background: #B8492F;
  opacity: 0.92;
}
.masthead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 25px;
  letter-spacing: 0.34em;
  text-transform: uppercase;
  color: rgba(51, 60, 80, 0.72);
}
.masthead .kicker { color: #B8492F; font-weight: 700; }
.masthead .issue { font-variant-numeric: tabular-nums; letter-spacing: 0.2em; }
.hero { display: flex; align-items: flex-end; gap: 56px; }
.index {
  font-family: 'Pioneer Serif', serif;
  font-size: 230px;
  line-height: 0.78;
  font-weight: 500;
  color: #B8492F;
  letter-spacing: -0.04em;
  opacity: 0.94;
}
.brand-mark {
  display: block;
  width: 34px;
  height: 34px;
  margin-bottom: 26px;
  border-radius: 50%;
  background: radial-gradient(circle at 36% 34%, #B8492F 0 46%, rgba(184,73,47,0.18) 62%, transparent 72%);
  box-shadow: 0 0 0 8px rgba(184, 73, 47, 0.08);
}
.hero-copy { max-width: 1320px; }
.eyebrow {
  margin: 0 0 26px;
  font-size: 28px;
  letter-spacing: 0.2em;
  color: rgba(51, 60, 80, 0.66);
  font-weight: 600;
}
h1 {
  margin: 0;
  font-family: 'Pioneer Serif', 'Noto Serif SC', serif;
  font-size: ${String(titleSize)}px;
  line-height: 1.16;
  font-weight: 600;
  letter-spacing: 0.008em;
}
.subtitle {
  margin: 34px 0 0;
  font-size: ${String(subtitleSize)}px;
  line-height: 1.5;
  color: rgba(51, 60, 80, 0.82);
  letter-spacing: 0.03em;
}
.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 30px;
  border-top: 1.5px solid rgba(51, 60, 80, 0.14);
  font-size: 27px;
  letter-spacing: 0.12em;
  color: rgba(51, 60, 80, 0.68);
}
.footer .dot-row { display: flex; align-items: center; gap: 16px; }
.footer .dot { width: 10px; height: 10px; border-radius: 50%; background: #B8492F; }
.footer .rule { width: 120px; height: 1.5px; background: rgba(51, 60, 80, 0.28); }
</style>
</head>
<body>
<div class="page">
  <header class="masthead">
    <span class="kicker">${escapeHtml(card.kicker)}</span>
    <span class="issue">Pioneer · M3 · 2026</span>
  </header>
  <main class="hero">
    ${indexBlock}
    <div class="hero-copy">
      <p class="eyebrow">${escapeHtml(card.footer)}</p>
      <h1>${escapeHtml(card.title)}</h1>
      <p class="subtitle">${escapeHtml(card.subtitle)}</p>
    </div>
  </main>
  <footer class="footer">
    <span class="dot-row"><span class="dot"></span>离线受控演示 · 不调用真实模型</span>
    <span class="rule"></span>
    <span>全离线可交互桌面演示</span>
  </footer>
</div>
</body>
</html>`;
};

const escapeHtml = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const renderCards = async () => {
  const cardFiles = clipDefinitions
    .filter((clip) => clip.kind === 'card')
    .map((clip) => path.join(cardsRoot, `${clip.id}.png`));
  if (reuseClips && cardFiles.every((file) => existsSync(file))) {
    console.error('[card] reusing rendered cards');
    return;
  }
  rmSync(cardsRoot, { force: true, recursive: true });
  mkdirSync(cardsRoot, { recursive: true });
  const fonts = {
    sans: readFileSync(sansFontPath).toString('base64'),
    serif: readFileSync(serifFontPath).toString('base64'),
  };
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport });
    for (const clip of clipDefinitions) {
      if (clip.kind !== 'card') continue;
      await page.setContent(buildCardHtml(clip.card, fonts), {
        waitUntil: 'load',
      });
      await page.evaluate(() => document.fonts.ready);
      await delay(150);
      const target = path.join(cardsRoot, `${clip.id}.png`);
      await page.screenshot({ path: target, animations: 'disabled' });
      console.error(
        `[card] ${clip.id} -> ${path.relative(repositoryRoot, target)}`,
      );
    }
  } finally {
    await browser.close().catch(() => undefined);
  }
};

const encodeCard = (clip) => {
  const image = path.join(cardsRoot, `${clip.id}.png`);
  if (!existsSync(image)) {
    throw new Error(`missing rendered card: ${image}`);
  }
  const output = path.join(clipsRoot, `${clip.id}.mp4`);
  if (reuseClips && existsSync(output)) return output;
  run('ffmpeg', [
    '-y',
    '-loop',
    '1',
    '-t',
    String(clip.duration),
    '-i',
    image,
    '-vf',
    `fps=${String(frameRate)},scale=${String(viewport.width)}:${String(
      viewport.height,
    )}:flags=lanczos,setsar=1,format=yuv420p`,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-an',
    '-movflags',
    '+faststart',
    output,
  ]);
  return output;
};

const readConcatDuration = (list) => {
  const text = readFileSync(list, 'utf-8');
  let total = 0;
  for (const match of text.matchAll(/^duration\s+([0-9.]+)/gm)) {
    total += Number(match[1]);
  }
  return total;
};

// The first act runs a little longer than its 18 s script because it also
// establishes the cover, pulse, search and pin states. Trim only its trailing
// freeze so the six real-machine acts stay inside the 125-145 s budget while
// every interaction remains visible.
const actTrimSeconds = { act1: 2.0 };

const encodeAct = (clip) => {
  const directory = path.join(framesRoot, clip.source);
  const list = path.join(directory, 'frames.ffconcat');
  if (!existsSync(list)) {
    throw new Error(
      `missing screencast list: ${list}. Run \`node tools/exhibition/materials/record-demo.mjs\` first.`,
    );
  }
  const sourceDuration = readConcatDuration(list);
  const trim = actTrimSeconds[clip.id] ?? 0;
  const targetDuration = Math.max(1, sourceDuration - trim);
  const output = path.join(clipsRoot, `${clip.id}.mp4`);
  if (reuseClips && existsSync(output)) return output;
  run('ffmpeg', [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-vf',
    `fps=${String(frameRate)},scale=${String(viewport.width)}:${String(
      viewport.height,
    )}:flags=lanczos,setsar=1,format=yuv420p`,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-t',
    targetDuration.toFixed(3),
    '-an',
    '-movflags',
    '+faststart',
    output,
  ]);
  return output;
};

const writeCaptions = (timeline) => {
  const cues = [];
  for (const entry of timeline) {
    if (entry.kind === 'card') {
      if (entry.id === 'card-title') {
        cues.push({
          start: 0.35,
          end: Math.max(1.4, entry.end - 0.35),
          text: '全离线可交互桌面演示 · 现场无需联网',
        });
      } else if (entry.id === 'card-ending') {
        cues.push({
          start: entry.start + 0.35,
          end: Math.max(entry.start + 1.4, entry.end - 0.35),
          text: '演示结束 · 现场可一键重置，继续亲手体验',
        });
      }
      continue;
    }
    const lines = captionLines[entry.source] ?? [];
    if (lines.length === 0) continue;
    const window = entry.end - entry.start;
    const segment = window / lines.length;
    for (const [index, line] of lines.entries()) {
      cues.push({
        start: entry.start + index * segment + 0.25,
        end: entry.start + (index + 1) * segment - 0.25,
        text: line,
      });
    }
  }

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${String(viewport.width)}`,
    `PlayResY: ${String(viewport.height)}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Caption,Noto Sans SC,46,&H00FDFCFA,&H00FDFCFA,&HA6503C33,&HA6503C33,-1,0,0,0,100,100,1,0,3,9,0,2,120,120,58,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const events = cues.map(
    (cue) =>
      `Dialogue: 0,${formatAssTime(cue.start)},${formatAssTime(
        cue.end,
      )},Caption,,0,0,0,,${escapeAssText(cue.text)}`,
  );
  writeFileSync(
    captionsPath,
    `${[...header, ...events].join('\n')}\n`,
    'utf-8',
  );
};

const encodeFinal = (combinedPath, crf) => {
  run('ffmpeg', [
    '-y',
    '-i',
    combinedPath,
    '-vf',
    `subtitles=${toPosixPath(path.relative(repositoryRoot, captionsPath))}`,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    String(crf),
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(frameRate),
    '-an',
    '-movflags',
    '+faststart',
    finalVideoPath,
  ]);
};

const toPosixPath = (value) => value.split(path.sep).join('/');

const extractKeyframes = (timeline) => {
  rmSync(keyframesRoot, { force: true, recursive: true });
  mkdirSync(keyframesRoot, { recursive: true });
  const picks = [];
  const title = timeline.find((entry) => entry.id === 'card-title');
  if (title)
    picks.push({ name: '00-title', time: (title.start + title.end) / 2 });
  for (const entry of timeline) {
    if (entry.kind !== 'act') continue;
    // Sample inside the first caption cue (which starts 0.25 s into the act)
    // instead of the segment midpoint, which lands in the intentional
    // 0.5 s gap between the two caption lines.
    picks.push({
      name: `${entry.id}-mid`,
      time: entry.start + (entry.end - entry.start) * 0.25,
    });
  }
  const ending = timeline.find((entry) => entry.id === 'card-ending');
  if (ending) {
    picks.push({ name: '07-ending', time: (ending.start + ending.end) / 2 });
  }
  for (const pick of picks) {
    const output = path.join(keyframesRoot, `${pick.name}.png`);
    run('ffmpeg', [
      '-y',
      '-ss',
      pick.time.toFixed(3),
      '-i',
      finalVideoPath,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      output,
    ]);
    console.error(
      `[keyframe] ${pick.name} @ ${pick.time.toFixed(2)} s -> ${toPosixPath(output)}`,
    );
  }
  return picks;
};

const verifyFinal = () => {
  const video = probeJson([
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height,avg_frame_rate,r_frame_rate,codec_name,pix_fmt',
    '-show_entries',
    'format=duration,size',
    '-of',
    'json',
    finalVideoPath,
  ]);
  const streams = probeJson([
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type',
    '-of',
    'json',
    finalVideoPath,
  ]);
  const stream = video.streams?.[0] ?? {};
  const duration = Number(video.format?.duration ?? 0);
  const size = statSync(finalVideoPath).size;
  const audioStreams = (streams.streams ?? []).filter(
    (entry) => entry.codec_type === 'audio',
  );
  const fpsValues = new Set(
    [stream.avg_frame_rate, stream.r_frame_rate].filter(Boolean),
  );
  const fpsOk = [...fpsValues].every((value) => value === '30/1');

  const report = {
    width: stream.width,
    height: stream.height,
    codec: stream.codec_name,
    pixelFormat: stream.pix_fmt,
    frameRates: [...fpsValues],
    durationSeconds: Number(duration.toFixed(3)),
    audioStreams: audioStreams.length,
    bytes: size,
    megabytes: Number((size / (1024 * 1024)).toFixed(2)),
  };

  if (report.width !== viewport.width || report.height !== viewport.height) {
    throw new Error(
      `VIDEO_RESOLUTION: expected 1920x1080, got ${String(report.width)}x${String(
        report.height,
      )}`,
    );
  }
  if (!fpsOk) {
    throw new Error(
      `VIDEO_FPS: expected 30/1, got ${report.frameRates.join(', ')}`,
    );
  }
  if (report.durationSeconds < 120 || report.durationSeconds > 180) {
    throw new Error(
      `VIDEO_DURATION: expected 120-180 s, got ${String(report.durationSeconds)}`,
    );
  }
  if (report.audioStreams !== 0) {
    throw new Error(
      `VIDEO_AUDIO: expected zero audio streams, got ${String(report.audioStreams)}`,
    );
  }
  if (size > maxVideoBytes) {
    throw new Error(
      `VIDEO_SIZE: ${String(report.megabytes)} MB exceeds the 15 MB budget`,
    );
  }
  return report;
};

const main = async () => {
  mkdirSync(assetsDirectory, { recursive: true });
  mkdirSync(videoDirectory, { recursive: true });
  if (!reuseClips) {
    rmSync(clipsRoot, { force: true, recursive: true });
  }
  mkdirSync(clipsRoot, { recursive: true });

  await renderCards();

  const timeline = [];
  let cursor = 0;
  for (const clip of clipDefinitions) {
    let file;
    let duration;
    if (clip.kind === 'card') {
      file = encodeCard(clip);
      duration = clip.duration;
    } else {
      file = encodeAct(clip);
      duration = probeDuration(file);
    }
    if (!(duration > 0)) {
      throw new Error(`empty clip duration for ${clip.id}`);
    }
    timeline.push({
      id: clip.id,
      kind: clip.kind,
      source: clip.source,
      file,
      start: cursor,
      end: cursor + duration,
      duration,
    });
    cursor += duration;
    console.error(
      `[clip] ${clip.id}: ${duration.toFixed(2)} s (ends ${cursor.toFixed(2)} s)`,
    );
  }

  writeCaptions(timeline);

  const listPath = path.join(clipsRoot, 'concat.txt');
  writeFileSync(
    listPath,
    `${timeline
      .map((entry) => `file '${toPosixPath(entry.file)}'`)
      .join('\n')}\n`,
    'utf-8',
  );
  const combinedPath = path.join(clipsRoot, 'combined.mp4');
  if (!(reuseClips && existsSync(combinedPath))) {
    run('ffmpeg', [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      combinedPath,
    ]);
  }

  let crf = 23;
  encodeFinal(combinedPath, crf);
  let report = verifyFinal();
  if (report.bytes > maxVideoBytes && crf < 24) {
    crf = 24;
    console.error(
      `[video] retrying at crf ${String(crf)} for the 15 MB budget`,
    );
    encodeFinal(combinedPath, crf);
    report = verifyFinal();
  }

  extractKeyframes(timeline);

  console.error('[video] ffprobe report:');
  console.log(JSON.stringify({ timeline, report, captionsPath }, null, 2));
};

await main();
