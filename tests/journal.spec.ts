import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'Europe/Moscow' });

test('female profile, all themes, offline journals and planning', async ({ context, page }) => {
  await page.clock.setFixedTime(new Date('2026-04-04T12:00:00+03:00'));
  await page.goto('./');
  await page.getByRole('button', { name: 'Начать', exact: true }).click();
  await page.getByRole('button', { name: 'Женский', exact: true }).click();
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  await page.getByLabel('Имя или псевдоним').fill('Лена');
  await page.getByLabel('Возраст', { exact: true }).fill('32');
  for (let step = 0; step < 4; step += 1) {
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Открыть приложение', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Привет, Лена.' })).toBeVisible();

  await page.goto('./#settings');
  const themes = ['AMOLED', 'Arctic', 'Rose', 'Ocean', 'Crimson', 'Forest', 'Gold', 'Graphite', 'Aurora', 'Copper', 'Custom', 'Neon'];
  for (const theme of themes) {
    const option = page.getByRole('button', { name: theme, exact: true });
    await option.click();
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }

  await page.getByLabel('Размер текста').selectOption('large');
  await expect(page.locator('html')).toHaveAttribute('data-text-size','large');
  await page.getByLabel('Повышенный контраст').click();
  await expect(page.locator('html')).toHaveAttribute('data-contrast','high');
  await page.getByLabel('Экономный визуальный режим').click();
  await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  await page.getByLabel('Экономный визуальный режим').click();
  await expect(page.locator('html')).toHaveAttribute('data-motion','on');
  await page.getByLabel('Компоновка главной').selectOption('wide');
  await page.getByLabel('Размер текста').selectOption('normal');
  await page.goto('./#home');
  await expect(page.locator('.dashboard')).toHaveClass(/dash-wide/);
  await page.getByRole('button',{name:'Карточки',exact:true}).click();
  await page.getByRole('button',{name:'Восстановление',exact:true}).click();
  await expect(page.locator('.metric-grid .metric').first()).toHaveAttribute('data-metric','sleep');
  for(const width of [320,768,1440]){
    await page.setViewportSize({width,height:900});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  }
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.goto('./#library');
  await page.getByLabel('Подборка').selectOption('animated');
  await page.getByRole('button', {name:/^Жим штанги лёжа/}).click();
  await expect(page.getByRole('heading', {name:'Демонстрация техники'})).toBeVisible();
  await page.getByRole('button',{name:'Конечное',exact:true}).click();
  await expect(page.getByLabel('Положение движения')).toHaveValue('100');
  await page.getByRole('button',{name:'Исходное',exact:true}).click();
  await expect(page.getByLabel('Положение движения')).toHaveValue('0');
  await page.getByLabel('Скорость').selectOption('0.5');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByRole('button',{name:'Воспроизвести',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Конечное',exact:true}).click();
  await expect(page.getByLabel('Положение движения')).toHaveValue('100');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.getByRole('button',{name:'Воспроизвести',exact:true})).toBeEnabled();
  await page.goto('./#settings');
  await page.getByLabel('Динамика интерфейса').selectOption('minimal');
  await expect(page.locator('html')).toHaveAttribute('data-motion-style','minimal');
  await page.getByLabel('Динамика интерфейса').selectOption('smooth');
  await page.goto('./#nutrition');
  await page.getByRole('button', { name: 'Добавить еду', exact: true }).click();
  await page.getByLabel('Поиск по продуктам, рецептам и штрихкодам').fill('яблоко');
  await page.getByRole('combobox', { name: 'Продукт', exact: true }).selectOption({ label: 'Яблоко с кожурой, сырое' });
  await page.getByLabel('Масса порции, г').fill('150');
  await page.getByRole('button', { name: 'Добавить в дневник', exact: true }).click();
  const apple = page.locator('.journey-list-row').filter({ hasText: 'Яблоко с кожурой, сырое' });
  await expect(apple).toContainText('150 г');
  await expect(apple).toContainText('78 ккал');
  await page.getByRole('button', { name: 'Вода', exact: true }).click();
  await page.getByRole('button', { name: '+250 мл', exact: true }).click();
  await expect(page.locator('.journey-water-value')).toHaveText('250 мл');

  await page.goto('./#sleep');
  await page.getByRole('button', { name: 'Записать сон', exact: true }).click();
  await page.getByLabel('Засыпание', { exact: true }).fill('2026-04-03T23:15');
  await page.getByLabel('Пробуждение', { exact: true }).fill('2026-04-04T07:15');
  await page.getByRole('button', { name: 'Сохранить сон', exact: true }).click();
  await expect(page.locator('.journey-water-value')).toContainText('8 ч 0 мин');
  await expect(page.getByText('23:15 – 07:15 · 8 ч 0 мин · Ручная запись', { exact: true })).toBeVisible();

  await page.goto('./#body');
  await page.getByRole('button', { name: 'Добавить замер', exact: true }).click();
  await page.getByLabel('Вес, кг', { exact: true }).fill('62.5');
  await page.getByRole('button', { name: 'Сохранить замер', exact: true }).click();
  await expect(page.getByText('Вес 62,5 кг', { exact: true })).toBeVisible();

  await page.goto('./#wellbeing');
  await page.getByRole('combobox', { name: 'Энергия', exact: true }).selectOption('2');
  await page.getByRole('button', { name: 'Сохранить самочувствие', exact: true }).click();
  await expect(page.getByText('Энергия 2/5', { exact: true })).toBeVisible();
  await page.getByLabel('Включить ведение цикла', { exact: true }).check();
  const cycle = page.getByRole('heading', { name: 'Дневник менструального цикла' }).locator('..').locator('..');
  await cycle.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await cycle.getByLabel('Симптомы и самочувствие').fill('Заметка о самочувствии');
  await cycle.getByRole('button', { name: 'Сохранить запись цикла', exact: true }).click();
  await expect(cycle.locator('.journey-list-row').getByText('Заметка о самочувствии', { exact: true })).toBeVisible();

  await page.goto('./#recovery');
  await expect(page.getByRole('heading', { name: 'Консервативный режим' })).toBeVisible();
  await expect(page.getByText('Низкая энергия.', { exact: true })).toBeVisible();
  await page.goto('./#coach');
  await expect(page.getByRole('heading', { name: 'Тренер MAKAK' })).toBeVisible();
  await expect(page.getByText('Низкая энергия.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сохранить черновик' })).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'План на несколько недель'})).toBeVisible();
  await page.getByLabel('Длительность цикла').selectOption('2');
  await page.getByLabel('Проверил оборудование, упражнения и расписание.').check();
  await expect(page.getByRole('button',{name:'Сохранить цикл в календарь'})).toBeDisabled();
  await page.goto('./#nutrition');
  await page.getByRole('button',{name:'Меню и покупки',exact:true}).click();
  await page.getByRole('button',{name:'Добавить блюдо в план',exact:true}).click();
  await page.getByLabel('Название блюда',{exact:true}).fill('Суп');
  await page.getByRole('button',{name:'Сохранить в меню',exact:true}).click();
  await expect(page.getByText('Суп',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Добавить из меню · 1',exact:true}).click();
  const shopping=page.locator('.shopping-row').filter({hasText:'Суп'});
  await expect(shopping).toBeVisible();
  await shopping.getByRole('checkbox').click();
  await expect(shopping.getByRole('checkbox')).toBeChecked();
  await page.reload();
  await page.getByRole('button',{name:'Меню и покупки',exact:true}).click();
  await expect(page.locator('.shopping-row').filter({hasText:'Суп'}).getByRole('checkbox')).toBeChecked();
  await page.goto('./#devices');
  await page.getByLabel('Таблица CSV с заголовками').setInputFiles({name:'scale.csv',mimeType:'text/csv',buffer:Buffer.from('time;mass\n2026-04-04 08:00;160')});
  await page.getByLabel('Название устройства').fill('Test scale');
  await page.getByLabel('Единица в таблице').selectOption('lb');
  await page.getByLabel('UTC-сдвиг для локального времени').fill('+03:00');
  await page.getByRole('button',{name:'Проверить сопоставление',exact:true}).click();
  await page.getByRole('button',{name:'Сохранить сопоставленные записи',exact:true}).click();
  await expect(page.getByText('Сохранено новых записей: 1.',{exact:true})).toBeVisible();
  await page.goto('./#progress');
  await expect(page.getByRole('heading', { name: 'Карта мышц' })).toBeVisible();
  await page.getByLabel('Вид карты').selectOption('front');
  await page.getByRole('button',{name:'Выбрать область: Грудь',exact:true}).press('Enter');
  await expect(page.getByRole('heading',{name:'Грудь',exact:true})).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Персональный отчёт' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сохранить HTML-отчёт' })).toBeVisible();
  const reportDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Сохранить HTML-отчёт' }).click();
  expect((await reportDownload).suggestedFilename()).toBe('MAKAK_FIT_Report_2026-04-04.html');
  await page.goto('./#calendar?date=2026-04-04');
  await page.getByRole('button', { name: 'Запланировать тренировку' }).click();
  await page.getByLabel('Название тренировки').fill('Тренировка с резинками');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByText('Тренировка с резинками', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Тренировка с резинками', { exact: true })).toBeVisible();
  await expect(page.getByText('Ночной сон', { exact: true })).toBeVisible();
});
