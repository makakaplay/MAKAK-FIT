import { expect, test, type Page } from '@playwright/test';

async function newProfile(page: Page, name: string) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Начать', exact: true }).click();
  await page.getByRole('button', { name: 'Женский', exact: true }).click();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByLabel('Имя или псевдоним').fill(name);
  for (let step = 0; step < 4; step += 1) {
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Открыть приложение', exact: true }).click();
  await page.getByRole('link', { name: 'Резервные копии', exact: true }).click();
}

async function downloadZip(page: Page, buttonName: string) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  return download;
}

test('экспортирует защищённую копию, восстанавливает профиль и отклоняет повреждённый архив', async ({ browser, baseURL, page }, testInfo) => {
  test.setTimeout(90_000);
  const password = 'проверенный пароль';
  await newProfile(page, 'Локальный профиль');
  await page.getByLabel('Защитить архив паролем').check();
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByLabel('Повторите пароль').fill(password);
  const path = testInfo.outputPath('MAKAK_FIT_Backup.zip');
  await (await downloadZip(page, 'Скачать все мои данные')).saveAs(path);

  const fresh = await browser.newContext({ baseURL });
  try {
    const restored = await fresh.newPage();
    await restored.goto('./');
    await restored.getByRole('button', { name: 'Восстановить данные', exact: true }).click();
    await restored.getByLabel('Резервная копия ZIP').setInputFiles(path);
    await restored.getByLabel('Пароль резервной копии').fill('другой пароль');
    await restored.getByRole('button', { name: 'Открыть архив' }).click();
    await expect(restored.getByRole('alert')).toContainText('Неверный пароль');
    await restored.getByLabel('Пароль резервной копии').fill(password);
    await restored.getByRole('button', { name: 'Открыть архив' }).click();
    await expect(restored.getByRole('heading', { name: 'Архив проверен' })).toBeVisible();
    await restored.getByRole('button', { name: 'Объединить данные' }).click();
    await expect(restored.getByRole('heading', { name: /Привет, Локальный профиль/ })).toBeVisible();
  } finally {
    await fresh.close();
  }

  await page.getByLabel('Резервная копия ZIP').setInputFiles({
    name: 'bad.zip', mimeType: 'application/zip', buffer: Buffer.from('bad'),
  });
  await expect(page.getByRole('alert')).toContainText('Недопустимый размер файла ZIP');
  await expect(page.getByRole('button', { name: 'Объединить данные' })).toBeHidden();
});

test('проверяет актуальность страховочной копии перед полной заменой', async ({ context, page }, testInfo) => {
  await newProfile(page, 'До замены');
  const path = testInfo.outputPath('MAKAK_FIT_Before_Change.zip');
  await (await downloadZip(page, 'Скачать все мои данные')).saveAs(path);
  await page.getByLabel('Резервная копия ZIP').setInputFiles(path);
  await page.getByRole('button', { name: 'Полное восстановление', exact: true }).click();
  await downloadZip(page, 'Скачать страховочную копию');

  const other = await context.newPage();
  await other.goto('./#profile');
  await other.getByLabel('Имя или псевдоним').fill('Из другого окна');
  await other.getByRole('button', { name: 'Сохранить профиль', exact: true }).click();
  await expect(other.getByRole('status')).toContainText('Изменения сохранены.');

  await page.getByLabel('Страховочная копия сохранена.', { exact: false }).check();
  await page.getByRole('button', { name: 'Заменить данные', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Данные изменились после создания копии.');

  await downloadZip(page, 'Скачать страховочную копию');
  await page.getByLabel('Страховочная копия сохранена.', { exact: false }).check();
  await page.getByRole('button', { name: 'Заменить данные', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Локальные данные восстановлены.');
  await other.reload();
  await expect(other.getByLabel('Имя или псевдоним')).toHaveValue('До замены');
});
