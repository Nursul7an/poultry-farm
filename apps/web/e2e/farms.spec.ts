import { test, expect, type Page } from '@playwright/test';

async function signIn(page: Page, who: RegExp) {
  await page.goto('/');
  await page.getByRole('button', { name: who }).click();
  await expect(page.getByRole('navigation', { name: 'Основное меню' })).toBeVisible();
}
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    localStorage.clear();
    for (const db of (await indexedDB.databases?.()) ?? []) if (db.name) indexedDB.deleteDatabase(db.name);
  });
});

test('director creates a second farm (own setup), the farm bar shows which farm is open and switches in one tap', async ({ page }) => {
  await signIn(page, /Директор/);
  await expect(page.getByRole('button', { name: 'Ферма: Бройлерная ферма (демо). Сменить ферму' })).toBeVisible();
  await page.goto('/farms');
  await expect(page.getByRole('article', { name: 'Бройлерная ферма (демо)' })).toContainText('Открыта');
  await page.getByRole('button', { name: '+ Новая ферма' }).click();
  const form = page.getByRole('form', { name: 'Ферма' });
  await form.getByLabel('Название фермы').fill('Ферма Ак-Суу');
  await form.getByLabel('Область, район').fill('Чуйская обл.');
  await form.getByLabel('Адрес').fill('с. Ак-Суу');
  await form.getByRole('button', { name: 'Создать и открыть ферму' }).click();
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByRole('button', { name: 'Ферма: Ферма Ак-Суу. Сменить ферму' })).toBeVisible();
  await expect(page.locator('.farm-switch')).toHaveCount(1); // only the open farm, once
  await expect(page.getByLabel('Название фермы')).toHaveValue('Ферма Ак-Суу');

  // One tap from any screen: the farm bar lists the other farm with its blocks.
  await page.getByRole('button', { name: /Ферма: Ферма Ак-Суу/ }).click();
  const menu = page.getByRole('dialog', { name: 'Выбор фермы' });
  await expect(menu.getByRole('button', { name: /Ферма Ак-Суу.*Открыта ✓/ })).toBeDisabled();
  await expect(menu.getByRole('button', { name: /Бройлерная ферма \(демо\).*5 бл\..*Открыть/ })).toBeVisible();
  await menu.getByRole('button', { name: /Бройлерная ферма \(демо\)/ }).click();
  await expect(page.getByText('Открыта ферма «Бройлерная ферма (демо)»')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Блок B' })).toContainText('День 23');

  await page.goto('/farms');
  await expect(page.getByRole('article', { name: 'Ферма Ак-Суу' })).toContainText('Чуйская обл., с. Ак-Суу');
  await expect(page.getByRole('article', { name: 'Ферма Ак-Суу' }).getByRole('button', { name: 'Открыть эту ферму' })).toBeVisible();
});

test('feed can be issued to an empty block; it joins the batch started there', async ({ page }) => {
  await signIn(page, /Директор/);
  await page.getByRole('link', { name: 'Корм' }).click();
  const e = page.locator('.row').filter({ hasText: 'Блок E' });
  await expect(e).toContainText('Пустой — корм войдёт в следующую партию');
  await e.getByRole('link', { name: 'Выдать' }).click();
  await expect(page.getByText('Блок E пустой: корм ляжет в бункер')).toBeVisible();
  await page.getByLabel('Мешков').fill('50');
  await page.getByRole('button', { name: 'Выдать 2 000 кг в Блок E' }).click();
  await expect(page.getByText('Выдано: 2 000 кг → Блок E')).toBeVisible();
  await expect.poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('farm-demo-v3')!).feedIssues.filter((i: any) => i.houseId === 'house-5' && !i.houseBatchId).length), { timeout: 15_000 }).toBe(1);
  await expect(page.locator('.row').filter({ hasText: 'Блок E' })).toContainText('2 000 кг');

  const year = new Date().getFullYear();
  await page.goto('/farm');
  await page.getByRole('article', { name: 'Блок E' }).getByRole('link', { name: `+ Новая партия E-${year}-01` }).click();
  await page.getByLabel('Цыплят по накладной').fill('15000');
  await page.getByRole('button', { name: `Начать партию E-${year}-01` }).click();
  await expect(page.getByText(`Партия E-${year}-01 начата`)).toBeVisible();
  await expect.poll(async () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('farm-demo-v3')!); const hb = s.hbs.find((h: any) => h.houseId === 'house-5'); return s.feedIssues.filter((i: any) => i.houseId === 'house-5' && i.houseBatchId === hb?.id).length; }), { timeout: 15_000 }).toBe(1);
});

test('director edits the farm profile: location, capacity per m²', async ({ page }) => {
  await signIn(page, /Директор/);
  await page.goto('/people');
  await page.getByRole('button', { name: 'Изменить ферму' }).click();
  const form = page.getByRole('form', { name: 'Ферма' });
  await expect(form.getByText(/Блоков: 5 · площадь 5\s000 м² · вместимость ≈ 85\s000 голов/)).toBeVisible();
  await form.getByLabel('Область, район').fill('Чуйская обл., Аламединский р-н');
  await form.getByLabel('Адрес').fill('с. Кант');
  await form.getByLabel('Голов на м² (вместимость)').fill('16');
  await expect(form.getByText(/вместимость ≈ 80\s000 голов/)).toBeVisible();
  await form.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Ферма сохранена')).toBeVisible();
  await expect(page.getByText('Чуйская обл., Аламединский р-н, с. Кант')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/вместимость ≈ 80\s000 гол/)).toBeVisible();
});
