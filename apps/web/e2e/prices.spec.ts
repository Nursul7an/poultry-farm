import { test, expect, type Page } from '@playwright/test';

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

test('director buys chicks with a price per chick: it is in «Деньги» at once', async ({ page }) => {
  await signIn(page, /Директор/);
  const year = new Date().getFullYear();
  await page.goto('/farm');
  await page.getByRole('article', { name: 'Блок E' }).getByRole('link', { name: `+ Новая партия E-${year}-01` }).click();
  await page.getByLabel('Цыплят по накладной').fill('15000');
  await page.getByLabel('Цена за цыплёнка, сом').fill('72');
  await expect(page.getByText(/Сумма за цыплят: 1\s080\s000 сом/)).toBeVisible();
  await page.getByRole('button', { name: `Начать партию E-${year}-01` }).click();
  await expect(page.getByText(`Партия E-${year}-01 начата`)).toBeVisible();
  await expect.poll(async () => { const s = await demo(page); const b = s.batches.find((x: any) => x.name === `E-${year}-01`); return s.prices.find((p: any) => p.kind === 'chick' && p.refId === b?.id)?.unitPrice; }, { timeout: 15_000 }).toBe(72);
  await page.getByRole('link', { name: 'Деньги' }).click();
  await page.getByRole('group', { name: 'Партия' }).getByRole('button', { name: `E-${year}-01 · Блок E` }).click();
  await expect(page.getByText(`Цыплята E-${year}-01`)).toHaveCount(0); // not in «Нужна цена»
});

test('director sells per kg of live weight with the price; no «пали в дороге» on a sale', async ({ page }) => {
  await signIn(page, /Директор/);
  await page.goto('/catch');
  await page.getByRole('group', { name: 'Блок' }).getByRole('button', { name: 'Блок A' }).click();
  await expect(page.getByLabel('Пало в дороге')).toHaveCount(0);
  await page.getByLabel('Покупатель').fill('Мясокомбинат');
  await page.getByLabel('Голов').fill('1000');
  await page.getByLabel('Кг живого веса', { exact: true }).fill('2450');
  await page.getByLabel('Цена за кг живого веса, сом').fill('165');
  await expect(page.getByText(/Средняя масса 2,450 кг · сумма 404\s250 сом/)).toBeVisible();
  await page.getByRole('button', { name: 'Сохранить сдачу' }).click();
  await expect.poll(async () => { const s = await demo(page); const h = s.handovers.find((x: any) => x.kg === 2450); return h ? [h.transportDead, s.prices.find((p: any) => p.kind === 'sale' && p.refId === h.id)?.unitPrice] : null; }, { timeout: 15_000 }).toEqual([0, 165]);
});

test('a worker records a sale without any price field', async ({ page }) => {
  await signIn(page, /Айгуль/);
  await page.goto('/catch');
  await expect(page.getByLabel('Кг живого веса', { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Цена/)).toHaveCount(0);
  await expect(page.getByLabel('Пало в дороге')).toHaveCount(0);
});
