export interface ExhibitionDemoStep {
  readonly action: 'text' | 'wait' | 'complete';
  readonly text?: string;
  readonly ms?: number;
}

export const EXHIBITION_DEMO_SCRIPT: readonly ExhibitionDemoStep[] = [
  {
    action: 'text',
    text: '【离线受控演示】这是 Pioneer 展览构建的离线演示回复，没有联网，也没有调用真实模型。',
  },
  { action: 'wait', ms: 800 },
  { action: 'complete' },
];
