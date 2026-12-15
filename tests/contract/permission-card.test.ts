import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  PermissionCard,
  type PermissionCardState,
} from '../../apps/desktop/src/renderer/components/PermissionCard';

const base = {
  operation: '对象：毕业项目的设计文档',
  scope: '路径：D:/Project/Pioneer/docs\n权限：只读；不写入、不执行命令',
  recipient: '接收方：本地示例运行器；不外发',
  expiry: '时效：仅此一次；目标变更或超时即失效',
};

const states: PermissionCardState[] = [
  'Awaiting',
  'Denied',
  'Expired',
  'Approved',
];

const render = (state: PermissionCardState, props = {}) =>
  renderToStaticMarkup(
    createElement(PermissionCard, { ...base, state, ...props }),
  );

describe('PermissionCard', () => {
  it('renders every reviewed state with its title, message and action labels', () => {
    const expected = new Map<PermissionCardState, string[]>([
      [
        'Awaiting',
        [
          '允许读取该内容？',
          '仅本次读取有效，拒绝后可继续对话',
          '允许本次',
          '拒绝',
        ],
      ],
      [
        'Denied',
        [
          '已拒绝本次读取',
          '未读取目标内容，可调整后重新核对',
          '重新核对',
          '返回对话',
        ],
      ],
      [
        'Expired',
        ['授权已失效', '请重新核对对象与范围后确认', '重新核对', '返回对话'],
      ],
      ['Approved', ['已批准读取', '等待执行读取', '撤回授权', '查看范围']],
    ]);
    for (const state of states) {
      const html = render(state);
      const texts = expected.get(state);
      if (!texts) throw new Error(`Missing expected copy for ${String(state)}`);
      expect(html).toContain(`data-state="${String(state)}"`);
      for (const text of texts) expect(html).toContain(text);
    }
  });

  it('reports actions to the caller and never grants on render', () => {
    const onAction = vi.fn();
    const html = render('Awaiting', { onAction });
    expect(onAction).not.toHaveBeenCalled();
    expect(html).toContain('允许本次');
    expect(html).toContain('拒绝');
  });

  it('keeps the design-only note out of runtime unless explicitly supplied', () => {
    expect(render('Awaiting')).not.toContain('设计预览');
    expect(
      render('Awaiting', {
        note: '设计预览 · 仅作展示',
      }),
    ).toContain('设计预览 · 仅作展示');
  });

  it('labels the section by its own heading and preserves scope newlines', () => {
    const html = render('Awaiting');
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(labelledBy).toBeTruthy();
    if (!labelledBy) throw new Error('PermissionCard has no labelled heading');
    expect(html).toContain(`id="${labelledBy}"`);
    expect(html).toContain('路径：D:/Project/Pioneer/docs');
    expect(html).toContain('权限：只读；不写入、不执行命令');
  });

  it('can disable preview actions without changing the reviewed copy', () => {
    const html = render('Awaiting', { disabled: true });
    expect(html).toContain('disabled=""');
    expect(html).toContain('允许本次');
    expect(html).toContain('拒绝');
  });
});
