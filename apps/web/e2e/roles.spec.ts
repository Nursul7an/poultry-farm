import { test, expect, type Page } from '@playwright/test';

// Role model v2.1: workers run every operation of their own houses and never see money; the director sees everything.
async function signIn(page: Page, who: RegExp) {
  await page.goto('/');
  await page.getByRole('button', { name: who }).click();
  await expect(page.getByRole('navigation', { name: 'Основное меню' })).toBeVisible();
}
const demo = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('farm-demo-v3')!));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    for (const db of (await indexedDB.databases?.()) ?? []) if (db.name) indexedDB.deleteDatabase(db.name);
  });
});

test('worker records a warehouse delivery offline (arrives once), then issues feed to the block oldest-expiry first', async ({ page, context }) => {
  await signIn(page, /Айгуль/);
  await page.getByRole('link', { name: 'Корм' }).click();
  await expect(page.getByRole('heading', { name: 'Склад кормов' })).toBeVisible();
  await expect(page.getByText(/Скоро истекает: Агрокорм ПК-5 Старт/)).toBeVisible(); // demo: starter expires in 9 days
  await context.setOffline(true);
  await page.getByRole('link', { name: '+ Поступление' }).click();
  await page.getByRole('group', { name: 'Тип корма' }).getByRole('button', { name: 'Рост' }).click();
  await page.getByLabel('Производитель, марка').fill('Кормовит Рост');
  await page.getByLabel('Мешков').fill('200');
  await expect(page.getByText(/Итого: 8\s000 кг/)).toBeVisible();
  await page.getByRole('button', { name: /90 дн\. от поступления/ }).click();
  await page.getByRole('button', { name: 'Записать поступление' }).click();
  await expect(page.getByRole('link', { name: /Кормовит Рост/ })).toContainText('ждёт отправки');
  expect(((await demo(page)).feedLots ?? []).filter((l: any) => l.product === 'Кормовит Рост')).toHaveLength(0);
  await context.setOffline(false);
  await expect.poll(async () => (await demo(page)).feedLots.filter((l: any) => l.product === 'Кормовит Рост' && l.kg === 8000).length, { timeout: 15_000 }).toBe(1);

  // Issue 25 bags to Блок A: the grower delivery that expires first is offered first.
  await page.getByRole('link', { name: 'Выдать в блок' }).click();
  await page.getByRole('group', { name: 'Блок' }).getByRole('button', { name: 'Блок A' }).click();
  const first = page.getByRole('radiogroup', { name: 'Поставка' }).locator('label').first();
  await expect(first).toContainText('Агрокорм ПК-6 Рост');
  await expect(first).toContainText('Выдавать первым');
  await page.getByLabel('Мешков').fill('25');
  await page.getByRole('button', { name: 'Выдать 1 000 кг в Блок A' }).click();
  await expect(page.getByRole('heading', { name: 'Склад кормов' })).toBeVisible();
  await expect.poll(async () => (await demo(page)).feedIssues.filter((i: any) => i.kg === 1000 && i.houseBatchId === 'hb-1' && i.lotId === 'lot-3').length, { timeout: 15_000 }).toBe(1);
  await expect(page.getByRole('link', { name: /Агрокорм ПК-6 Рост/ }).first()).toContainText('Осталось 15 000 из 48 000 кг');
});

test('worker never sees money and cannot open the director screens', async ({ page }) => {
  await signIn(page, /Айгуль/);
  for (const path of ['/today', '/history', '/feed', '/health', '/more', '/placement', '/weighing', '/catch']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const text = await page.locator('main').innerText();
    expect(text, path).not.toMatch(/\d\s?сом|выручк|прибыл|себестоим/i);
  }
  await page.goto('/money');
  await expect(page).toHaveURL(/\/today$/);
  await page.goto('/events');
  await expect(page).toHaveURL(/\/today$/);
});

test('treatment blocks an early catch; override with a reason reaches the director', async ({ page }) => {
  await signIn(page, /Айгуль/);
  await page.getByRole('link', { name: 'Здоровье' }).click();
  await page.getByRole('group', { name: 'Блок' }).getByRole('button', { name: 'Блок B' }).click();
  await page.getByLabel('Препарат').fill('Амоксициллин 10%');
  await page.getByRole('button', { name: 'Сохранить лечение' }).click();
  await expect(page.getByText(/Сохранено\. Убой не ранее .* Директор уведомлён/)).toBeVisible();
  await page.getByRole('link', { name: 'Сегодня' }).click();
  await expect(page.getByText(/Лечение: Амоксициллин 10%, день 1 из 5/)).toBeVisible();

  await page.goto('/catch');
  await page.getByLabel('Дата отлова').fill(await page.evaluate(() => { const d = new Date(Date.now() + 3 * 86_400_000); return d.toISOString().slice(0, 10); }));
  await expect(page.getByText('■ Отлов раньше конца срока ожидания')).toBeVisible();
  await page.getByRole('button', { name: 'Сохранить план' }).click();
  await expect(page.getByText(/перенесите дату или укажите причину/)).toBeVisible();
  await page.getByLabel(/Или причина/).fill('покупатель забирает раньше');
  await page.getByRole('button', { name: 'Сохранить план' }).click();
  await expect(page.getByText('План сохранён. Директор уведомлён о причине.')).toBeVisible();
  await expect.poll(async () => (await demo(page)).overrides.length, { timeout: 10_000 }).toBe(1);

  await page.goto('/queue');
  await page.getByRole('button', { name: /Выйти/ }).click();
  await signIn(page, /Директор/);
  await page.getByRole('link', { name: 'События' }).click();
  await expect(page.getByText(/Отлов в срок ожидания .* Причина: покупатель забирает раньше/)).toBeVisible();
  await expect(page.getByText(/Лечение: Амоксициллин 10%/)).toBeVisible();
});

test('«Финансы»: price what is missing, a batch page with its share of shared costs, a cost for one batch, debts', async ({ page }) => {
  await signIn(page, /Директор/);
  const year = new Date().getFullYear();
  await page.getByRole('link', { name: 'Финансы' }).click();
  await page.getByRole('tab', { name: /Нужна цена/ }).click();
  const row = page.getByRole('textbox', { name: /Склад · Рост 48,0 т · Агрокорм ПК-6 Рост: цена за тонну/ });
  await row.fill('38000');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByText('Цена сохранена')).toBeVisible();
  await expect(page.getByText('Всё оценено ✔')).toBeVisible();

  // A batch page: its costs include its share of the farm's shared costs (split by chicks placed).
  // Running and sold batches are separate: sold ones with revenue and profit, running ones with money put in.
  await page.getByRole('tab', { name: /^Проданы/ }).click();
  const sold = page.getByRole('tabpanel', { name: 'Проданные партии' });
  await expect(sold.getByText('Выручка', { exact: true })).toBeVisible();
  await expect(sold.getByRole('link', { name: new RegExp(`C-${year}-01`) })).toHaveCount(0);
  await page.getByRole('tab', { name: /^Идут/ }).click();
  await expect(page.getByRole('tabpanel', { name: 'Идущие партии' })).toContainText('Итого вложено');
  await page.getByRole('link', { name: new RegExp(`C-${year}-01 · Блок C`) }).click();
  await expect(page.getByRole('heading', { name: `Партия C-${year}-01` })).toBeVisible();
  await expect(page.getByText('Доля общих затрат фермы', { exact: false }).first()).toBeVisible();

  await page.goto('/money?tab=costs');
  const form = page.getByRole('form', { name: 'Добавить затрату' });
  await form.getByRole('button', { name: 'Подстилка' }).click();
  await form.getByLabel('Сумма, сом').fill('85000');
  await form.getByLabel('На что').selectOption({ label: `Только C-${year}-01 · Блок C` });
  await form.getByRole('button', { name: 'Добавить', exact: true }).click();
  await expect(page.getByText(`Затрата добавлена в C-${year}-01`)).toBeVisible();
  expect((await demo(page)).costs.some((c: any) => c.amount === 85000 && c.category === 'litter' && c.batchId === 'batch-3')).toBe(true);

  // Debts: last year's buyer of Блок B paid 60 %; a payment reduces the debt.
  await page.getByRole('tab', { name: /^Долги/ }).click();
  await expect(page.getByText(/ИП Асанов · B-\d{4}-07/)).toBeVisible();
  await page.getByLabel('Оплата ИП Асанов').fill('100000');
  await page.getByRole('button', { name: 'Оплата' }).click();
  await expect(page.getByText('Оплата записана')).toBeVisible();
});

test('«История партий»: closed batches with result and profit; filter by block; opens the batch', async ({ page }) => {
  await signIn(page, /Директор/);
  const prev = new Date().getFullYear() - 1;
  await page.getByRole('link', { name: 'История партий' }).first().click();
  await expect(page.getByRole('heading', { name: 'История партий' })).toBeVisible();
  const a = page.getByRole('link', { name: `Партия A-${prev}-07` });
  await expect(a).toContainText('сохр. 97,2%');
  await expect(a).toContainText('FCR 1,58');
  await expect(page.getByRole('link', { name: `Партия B-${prev}-07` })).toBeVisible();
  await page.getByRole('group', { name: 'Блок' }).getByRole('button', { name: 'Блок B' }).click();
  await expect(page.getByRole('link', { name: `Партия A-${prev}-07` })).toHaveCount(0);
  await page.getByRole('link', { name: `Партия B-${prev}-07` }).click();
  await expect(page.getByRole('heading', { name: `Партия B-${prev}-07` })).toBeVisible();
  await expect(page.getByText('Итог выращивания')).toBeVisible();
  await expect(page.getByText(/долг/).first()).toBeVisible();

  // From a block: its past batches.
  await page.goto('/farm');
  await page.getByRole('article', { name: 'Блок A' }).getByRole('link', { name: 'Прошлые партии блока →' }).click();
  await expect(page.getByRole('link', { name: `Партия A-${prev}-07` })).toBeVisible();
  await expect(page.getByRole('link', { name: `Партия B-${prev}-07` })).toHaveCount(0);
});

test('closing a batch = selling it: sale with price per kg, production and financial result, then the block is empty', async ({ page }) => {
  await signIn(page, /Директор/);
  const year = new Date().getFullYear();
  await page.goto('/farm');
  await page.getByRole('article', { name: 'Блок D' }).getByRole('link', { name: 'Продать и закрыть' }).click();
  await expect(page.getByRole('heading', { name: `Продажа и закрытие D-${year}-01` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сначала запишите продажу' })).toBeDisabled();

  const sale = page.getByRole('form', { name: 'Новая продажа' });
  await sale.getByLabel('Покупатель').fill('Мясокомбинат «Ала-Тоо»');
  await sale.getByLabel('Голов').fill('16000');
  await sale.getByLabel('Кг живого веса', { exact: true }).fill('24000');
  await sale.getByLabel('Цена за кг, сом').fill('165');
  await expect(sale.getByText(/сумма 3\s960\s000 сом/)).toBeVisible();
  await sale.getByRole('button', { name: 'Записать продажу' }).click();
  await expect(page.getByText(/Мясокомбинат «Ала-Тоо» · /)).toBeVisible();

  const pnl = page.getByRole('region', { name: '3. Финансовый итог' });
  await expect(pnl).toContainText('Выручка');
  await expect(pnl).toContainText('3 960 000');
  await expect(pnl).toContainText('Итого себестоимость');
  await expect(pnl).toContainText('Цена продажи, кг');
  await page.getByRole('button', { name: `Закрыть партию D-${year}-01` }).click();

  // Lands on the batch's finance page; the result is stored with the batch.
  await expect(page.getByText(`Партия D-${year}-01 закрыта. Итог сохранён`)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Финансовый результат' })).toContainText('165');
  const stored = (await demo(page)).batches.find((b: any) => b.id === 'batch-4');
  expect([stored.status, stored.result.finance.revenue, stored.result.handedBirds]).toEqual(['closed', 3960000, 16000]);

  await page.goto('/farm');
  await expect(page.getByRole('region', { name: 'Пустые блоки' }).getByRole('article', { name: 'Блок D' })).toBeVisible();
  const d = page.getByRole('article', { name: 'Блок D' });
  await expect(d).toContainText(`Прошлая партия D-${year}-01`);
  await expect(d.getByRole('link', { name: `+ Новая партия D-${year}-02` })).toBeVisible();
  await page.goto('/batches');
  await expect(page.getByRole('link', { name: `Партия D-${year}-01` })).toContainText('выручка 3 960 000');

  // The worker of Блок D no longer has it among running blocks; a new batch there is the director's to start.
  await page.goto('/queue');
  await page.getByRole('button', { name: /Выйти/ }).click();
  await signIn(page, /Нурлан/);
  const wd = page.getByRole('article', { name: 'Блок D' });
  await expect(wd).toContainText('Новую партию начинает директор');
  await expect(wd.getByRole('link', { name: /Новая партия/ })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Мои блоки' })).toHaveCount(0); // only Блок C is running now
});

test('worker records weighing, several weights at once (director sees it); an old placement is read-only after 48 h', async ({ page }) => {
  await signIn(page, /Нурлан/);
  await page.goto('/weighing');
  await page.getByLabel('Вес, г').fill('9000');
  await page.getByRole('button', { name: 'Добавить' }).click();
  await expect(page.getByText('Проверьте вес: 9000 г (от 20 до 6000)')).toBeVisible();
  await page.getByLabel('Вес, г').fill('980 1020 1000');
  await page.getByRole('button', { name: 'Добавить' }).click();
  for (const g of ['1100', '900']) { await page.getByLabel('Вес, г').fill(g); await page.getByRole('button', { name: 'Добавить' }).click(); }
  await expect(page.locator('.tile').filter({ hasText: 'CV%' })).toContainText('7,2');
  await page.getByRole('button', { name: 'Сохранить взвешивание' }).click();
  await expect(page.getByText('Сохранено', { exact: true })).toBeVisible();
  // The placement was recorded 23 days ago: past the 48 h window, so the worker's checks are read-only now.
  await page.goto('/placement');
  await expect(page.getByText(/Прошло больше 48 часов после посадки/)).toBeVisible();
  await expect(page.getByLabel('24 ч · норма ≥ 95')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Сохранить посадку' })).toHaveCount(0);

  await expect(page.getByRole('link', { name: 'Отправлено' })).toBeVisible();
  await page.goto('/queue');
  await page.getByRole('button', { name: /Выйти/ }).click();
  await signIn(page, /Директор/);
  await page.goto('/events');
  await expect(page.getByText(/Взвешивание: 1\s000 г, 5 гол\., CV 7,2%/)).toBeVisible();
});

test('a batch closed without a sale can be returned to work to record the sale', async ({ page }) => {
  await signIn(page, /Директор/);
  const year = new Date().getFullYear();
  await page.goto('/farm');
  await page.getByRole('article', { name: 'Блок C' }).getByRole('link', { name: 'Продать и закрыть' }).click();
  await page.getByLabel(/Партия списана без продажи/).check();
  await page.getByRole('button', { name: `Закрыть партию C-${year}-01` }).click();
  await expect(page.getByText(/закрыта без продажи — выручки нет/)).toBeVisible();
  await page.getByRole('button', { name: 'Вернуть в работу и записать продажу' }).click();
  await expect(page.getByRole('heading', { name: `Продажа и закрытие C-${year}-01` })).toBeVisible();
  expect((await demo(page)).batches.find((b: any) => b.id === 'batch-3').status).toBe('open');
});

test('a worker cannot open the new-batch screen', async ({ page }) => {
  await signIn(page, /Нурлан/);
  await page.goto('/batch/new/house-4');
  await expect(page).toHaveURL(/\/today$/);
});
