import type { ControlledScript } from '../harness/controlled-adapter';

export const EXHIBITION_DEMO_SCRIPT: ControlledScript = {
  steps: [
    {
      action: 'text',
      text: '【离线受控演示】这是 Pioneer 展览构建的受控适配器回复，没有联网，也没有调用真实模型。先读取已批准的项目材料。',
    },
    {
      action: 'tool',
      request: { tool: 'read_file', arguments: { path: 'README.md' } },
    },
    {
      action: 'text',
      text: '【离线受控演示】已读取 README；运行状态、只读面板与数据边界仍按产品契约显示。',
    },
    { action: 'wait', ms: 800 },
    { action: 'complete' },
  ],
};
