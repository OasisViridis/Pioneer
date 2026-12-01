import type { ControlledScript } from '../harness/controlled-adapter';

export const EXHIBITION_DEMO_SCRIPT: ControlledScript = {
  steps: [
    {
      action: 'text',
      text: '【离线受控演示】这是 Pioneer 展览构建的受控适配器回复，没有联网，也没有调用真实模型。运行状态、只读面板与数据边界仍按产品契约显示。',
    },
    { action: 'complete' },
  ],
};
