const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

async function clickIfVisible(locator) {
  if (await locator.isVisible().catch(() => false)) {
    await locator.click().catch(() => {});
    return true;
  }
  return false;
}

async function bootstrapProject(page) {
  // If startup card is present, create a temp project automatically.
  const newProjectBtn = page.locator('button:has-text("New Project")').first();
  if (!(await newProjectBtn.isVisible().catch(() => false))) return;

  await newProjectBtn.click().catch(() => {});
  await page.waitForTimeout(600);

  // Project name dialog
  const projectNameInput = page.locator('input[type="text"]').last();
  if (await projectNameInput.isVisible().catch(() => false)) {
    const name = `DocShots_${Date.now()}`;
    await projectNameInput.fill(name).catch(() => {});
    const okBtn = page.locator('button:has-text("OK")').first();
    await clickIfVisible(okBtn);
  }

  await page.waitForTimeout(900);

  // Parent folder chooser modal
  const parentHeading = page.locator('text=Select Parent Folder').first();
  const projectHeading = page.locator('text=Select Project Folder').first();
  if ((await parentHeading.isVisible().catch(() => false)) || (await projectHeading.isVisible().catch(() => false))) {
    const pathInput = page.locator('input').first();
    if (await pathInput.isVisible().catch(() => false)) {
      await pathInput.fill('C:/Users/Jairo/Desktop/game engine/tmp').catch(() => {});
      await page.keyboard.press('Enter').catch(() => {});
      await page.waitForTimeout(500);
    }
    const selectBtn = page.locator('button:has-text("Select Folder")').first();
    await clickIfVisible(selectBtn);
  }

  // wait for startup flow to disappear
  for (let i = 0; i < 40; i += 1) {
    const stillStartup = await page.locator('button:has-text("New Project")').first().isVisible().catch(() => false);
    const stillChooser = await page.locator('text=Select Parent Folder').first().isVisible().catch(() => false)
      || await page.locator('text=Select Project Folder').first().isVisible().catch(() => false);
    if (!stillStartup && !stillChooser) break;
    await page.waitForTimeout(500);
  }
}

(async () => {
  const outDir = path.resolve('Documentation/site/docs/public/images/editor/3d-view-navigation');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();

  await page.goto('http://127.0.0.1:8080/?v=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2200);

  await bootstrapProject(page);
  await page.waitForSelector('#toolbar', { state: 'visible', timeout: 120000 });
  await page.waitForTimeout(2200);

  // Ensure modal dialogs are gone
  const cancelBtn = page.locator('button:has-text("Cancel")').first();
  if (await cancelBtn.isVisible().catch(() => false)) {
    await cancelBtn.click().catch(() => {});
    await page.waitForTimeout(500);
  }

  // 01 - Layout overview
  await page.screenshot({ path: path.join(outDir, '01-layout-overview-placeholder.png') });

  // 02 - Toolbar menus
  await page.screenshot({ path: path.join(outDir, '02-toolbar-menus-placeholder.png'), clip: { x: 0, y: 0, width: 1920, height: 170 } });

  // 06 - Viewport with gizmo controls
  const viewport = page.locator('#panel-viewport-container').first();
  if (await viewport.isVisible().catch(() => false)) {
    const vb = await viewport.boundingBox();
    if (vb) {
      const clip = {
        x: Math.max(0, Math.floor(vb.x)),
        y: Math.max(0, Math.floor(vb.y)),
        width: Math.min(1920 - Math.floor(vb.x), Math.floor(vb.width)),
        height: Math.min(1080 - Math.floor(vb.y), Math.floor(vb.height))
      };
      await page.screenshot({ path: path.join(outDir, '06-gizmo-controls-placeholder.png'), clip });
    } else {
      await page.screenshot({ path: path.join(outDir, '06-gizmo-controls-placeholder.png') });
    }
  } else {
    await page.screenshot({ path: path.join(outDir, '06-gizmo-controls-placeholder.png') });
  }

  // 08 - User Preferences > Keymap
  const fileBtn = page.locator('button.tool-btn', { hasText: 'File' }).first();
  await fileBtn.hover().catch(() => {});
  await page.waitForTimeout(450);
  let prefLink = page.locator('a', { hasText: 'User Preferences' }).first();
  if (!(await prefLink.isVisible().catch(() => false))) {
    await fileBtn.click().catch(() => {});
    await page.waitForTimeout(500);
  }
  prefLink = page.locator('a', { hasText: 'User Preferences' }).first();
  if (await prefLink.isVisible().catch(() => false)) {
    await prefLink.click().catch(() => {});
  }

  await page.waitForTimeout(1200);
  const keymapTab = page.locator('[data-pref-tab="keymap"]').first();
  if (await keymapTab.isVisible().catch(() => false)) {
    await keymapTab.click().catch(() => {});
  }
  await page.waitForTimeout(1700);

  const prefPanel = page.locator('#panel-preferences-container').first();
  if (await prefPanel.isVisible().catch(() => false)) {
    const pb = await prefPanel.boundingBox();
    if (pb) {
      const clip = {
        x: Math.max(0, Math.floor(pb.x)),
        y: Math.max(0, Math.floor(pb.y)),
        width: Math.min(1920 - Math.floor(pb.x), Math.floor(pb.width)),
        height: Math.min(1080 - Math.floor(pb.y), Math.floor(pb.height))
      };
      await page.screenshot({ path: path.join(outDir, '08-keymap-preferences-placeholder.png'), clip });
    } else {
      await page.screenshot({ path: path.join(outDir, '08-keymap-preferences-placeholder.png') });
    }
  } else {
    await page.screenshot({ path: path.join(outDir, '08-keymap-preferences-placeholder.png') });
  }

  await browser.close();
  console.log('SCREENSHOTS_OK');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
