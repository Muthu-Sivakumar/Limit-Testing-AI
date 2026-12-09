import { test, expect } from '@playwright/test';

test('page loads with a canvas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('canvas#game')).toBeVisible();
  expect(errors).toEqual([]);
});
