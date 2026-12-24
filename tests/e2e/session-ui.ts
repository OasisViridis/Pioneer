import type { Page } from '@playwright/test';

/** Drive the public UI; project identity and conversation identity remain separate. */
export async function newSessionForProject(
  page: Page,
  projectName: string,
  title = projectName,
): Promise<void> {
  await page.getByRole('tab', { name: '主页', exact: true }).click();
  await page
    .getByRole('button', { name: `打开项目 ${projectName}`, exact: true })
    .click();
  await page.getByRole('button', { name: '新建会话', exact: true }).click();
  await page.getByRole('button', { name: '重命名会话', exact: true }).click();
  await page
    .getByRole('textbox', { name: '会话名称', exact: true })
    .fill(title);
  await page.getByRole('button', { name: '保存名称', exact: true }).click();
}

export async function startReadOnlyRun(
  page: Page,
  task: string,
): Promise<void> {
  await page
    .getByRole('textbox', { name: '给 Agent 的消息', exact: true })
    .fill(task);
  await page.getByRole('button', { name: '发起运行', exact: true }).click();
}

export async function startWorkspaceWriteRun(
  page: Page,
  task: string,
  targetFilePattern: RegExp,
): Promise<void> {
  await page
    .getByRole('textbox', { name: '给 Agent 的消息', exact: true })
    .fill(task);
  await page.getByRole('button', { name: '权限档位', exact: true }).click();
  await page
    .getByRole('menu', { name: '权限档位', exact: true })
    .getByRole('menuitemradio', { name: /写入前询问/ })
    .click();
  await page
    .getByRole('button', { name: '选择写入目标文件', exact: true })
    .click();
  await page
    .getByRole('menu', { name: '外发材料选择', exact: true })
    .getByRole('menuitemradio', { name: targetFilePattern })
    .click();
  await page.getByRole('button', { name: '请求写入', exact: true }).click();
  await page
    .getByRole('group', { name: '写入授权', exact: true })
    .getByRole('button', { name: /允许本次/ })
    .click();
}
