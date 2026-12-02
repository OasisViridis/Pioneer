import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('docs/exhibition/video', { recursive: true });
mkdirSync('tmp', { recursive: true });
const images = [
  'docs/exhibition/Pioneer-展台屏幕-1920x1080.png',
  'docs/exhibition/assets/01-library.png',
  'docs/exhibition/assets/02-workbench.png',
  'docs/exhibition/assets/06-run-log.png',
  'docs/exhibition/assets/05-settings.png',
];
const inputs = images.flatMap((path) => ['-loop', '1', '-t', '6', '-i', path]);
const fade = images
  .map(
    (_, index) =>
      `[${String(index)}:v]scale=1920:1080,setsar=1,fade=t=in:st=0:d=0.5,fade=t=out:st=5.5:d=0.5[v${String(index)}]`,
  )
  .join(';');
const concat = images.map((_, index) => `[v${String(index)}]`).join('');
const filter = `${fade};${concat}concat=n=${String(images.length)}:v=1:a=0[vc];[vc]subtitles=docs/exhibition/assets/captions.ass[v]`;

const base = spawnSync(
  'ffmpeg',
  [
    '-y',
    ...inputs,
    '-filter_complex',
    filter,
    '-map',
    '[v]',
    '-r',
    '30',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-t',
    '30',
    'tmp/exhibition-base.mp4',
  ],
  { stdio: 'inherit' },
);
if (base.status !== 0) process.exit(base.status ?? 1);

const loop = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-stream_loop',
    '5',
    '-i',
    'tmp/exhibition-base.mp4',
    '-c',
    'copy',
    '-t',
    '180',
    'docs/exhibition/video/Pioneer-展览循环-1080p.mp4',
  ],
  { stdio: 'inherit' },
);
process.exit(loop.status ?? 1);
