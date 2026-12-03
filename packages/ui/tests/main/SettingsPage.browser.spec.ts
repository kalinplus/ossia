import { expect, test, type Locator } from '@playwright/test';

import { mockManagement } from './management.ts';

test('about description keeps a consistent maximum width across fonts', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 720 });
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '关于', exact: true }).click();
  const description = page.locator('.about-page > .page-description');
  await description.evaluate((element) => {
    element.textContent = '说明内容 '.repeat(100);
  });
  for (const font of ['Arial', 'monospace']) {
    await description.evaluate((element, fontFamily) => {
      element.style.fontFamily = fontFamily;
    }, font);
    expect((await description.boundingBox())!.width).toBeCloseTo(720, 0);
  }
  await page.setViewportSize({ width: 580, height: 720 });
  expect(await description.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );
});

test('page introductions limit their width and wrap on narrow windows', async ({ page }) => {
  await page.setViewportSize({ width: 1020, height: 720 });
  await mockManagement(page);
  await page.goto('/main.html');
  for (const name of ['技能', '乐谱识别']) {
    await page.getByRole('button', { name, exact: true }).click();
    const intro = page.locator('.page-intro');
    const description = intro.locator('p');
    await expect(description).toBeVisible();
    const widths = await description.evaluate((element) => ({
      description: element.getBoundingClientRect().width,
      available: element.parentElement!.getBoundingClientRect().width,
    }));
    expect(widths.description).toBeCloseTo(widths.available, 0);
    if (name === '乐谱识别') {
      const lines = await description.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set([...range.getClientRects()].map((rect) => rect.top)).size;
      });
      expect(lines).toBe(2);
    }
    await page.setViewportSize({ width: 1600, height: 720 });
    const wideWidths = await description.evaluate((element) => ({
      description: element.getBoundingClientRect().width,
      available: element.parentElement!.getBoundingClientRect().width,
    }));
    expect(wideWidths.description).toBeLessThan(wideWidths.available);
    expect(wideWidths.description).toBeCloseTo(720, 0);
    await page.setViewportSize({ width: 580, height: 720 });
    expect(
      await description.evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBe(true);
    await page.setViewportSize({ width: 1020, height: 720 });
  }
});

test('enabled settings selectors show the pointer cursor', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await expect(page.getByRole('button', { name: '常规', exact: true })).toHaveCSS(
    'cursor',
    'pointer',
  );
  await page.getByRole('button', { name: '常规', exact: true }).click();
  await expect(page.getByLabel('语言')).toHaveCSS('cursor', 'pointer');
});

test('settings keep their pointer cursor while preferences are saving', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '常规', exact: true }).click();
  await page.evaluate(() => {
    const target = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (command: string, args?: unknown) => Promise<unknown> };
      finishPreferenceSave: () => void;
    };
    const original = target.__TAURI_INTERNALS__.invoke;
    target.__TAURI_INTERNALS__.invoke = async (command, args) => {
      if (command === 'management_preferences_change') {
        await new Promise<void>((resolve) => {
          target.finishPreferenceSave = resolve;
        });
      }
      return original(command, args);
    };
  });
  const light = page.getByRole('group', { name: '颜色主题' }).getByRole('button', { name: '浅色' });
  const language = page.getByLabel('语言');
  await language.evaluate((element) => {
    (window as unknown as { originalControl: Element }).originalControl = element;
  });
  const originalOpacity = await language.evaluate((element) => getComputedStyle(element).opacity);
  await light.click();
  await expect(light).toBeDisabled();
  await expect(light).toHaveCSS('cursor', 'pointer');
  await expect(language).toHaveCSS('cursor', 'pointer');
  await expect(language).toHaveCSS('opacity', originalOpacity);
  expect(
    await language.evaluate(
      (element) => element === (window as unknown as { originalControl: Element }).originalControl,
    ),
  ).toBe(true);
  await page.evaluate(() =>
    (window as unknown as { finishPreferenceSave: () => void }).finishPreferenceSave(),
  );
  await expect(light).toBeEnabled();
});

test('startup behavior is saved alongside other preferences', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '常规', exact: true }).click();
  const startup = page.getByRole('group', { name: '首次启动' });
  await expect(startup.getByRole('button', { name: '打开管理窗口' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await startup.getByRole('button', { name: '最小化到托盘' }).click();
  await expect(startup.getByRole('button', { name: '最小化到托盘' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('group', { name: '颜色主题' }).getByRole('button', { name: '浅色' }).click();
  await expect(startup.getByRole('button', { name: '最小化到托盘' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('external language changes update management settings', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '常规', exact: true }).click();
  await page.evaluate(() =>
    (window as Window & { emitLanguage?: (language: string) => void }).emitLanguage?.('en-US'),
  );
  await expect(page.getByLabel('Language')).toHaveValue('en-US');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Light' }).click();
  await expect(page.getByLabel('Language')).toHaveValue('en-US');
});

test('management descriptions wrap while controls stay on one row', async ({ page }, testInfo) => {
  await mockManagement(page, { ossiaOmrEnabled: true });
  await page.goto('/main.html');
  await page.getByRole('button', { name: '常规', exact: true }).click();
  for (const language of ['zh-CN', 'en-US']) {
    await page.locator('.settings-select').selectOption(language);
    for (const width of [760, 860, 1080]) {
      await page.setViewportSize({ width, height: 720 });
      const note = page.locator('.setting-copy .setting-note').first();
      expect(await note.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
      if (width === 860) {
        expect(
          await note.evaluate(
            (element) =>
              element.getBoundingClientRect().height /
              Number.parseFloat(getComputedStyle(element).lineHeight),
          ),
        ).toBeGreaterThan(1);
      }
      const controls = page.getByRole('group', {
        name: language === 'en-US' ? 'Click tray icon' : '点击托盘图标',
      });
      for (const button of await controls.getByRole('button').all()) {
        expect(
          await button.evaluate((element) => element.scrollHeight <= element.clientHeight),
        ).toBe(true);
      }
      await page
        .getByRole('button', {
          name: language === 'en-US' ? 'Score transcription' : '乐谱识别',
        })
        .click();
      if (language === 'en-US' && width === 1080) {
        await page.screenshot({ path: testInfo.outputPath('omr-settings-english.png') });
      }
      const keyRow = page.locator('.github-token-row').first();
      const [copyLeft, controlLeft] = await keyRow.evaluate((row) => {
        const copy = row.querySelector('.setting-copy')?.getBoundingClientRect();
        const control = row.querySelector('.github-token-control')?.getBoundingClientRect();
        return [copy?.left ?? 0, control?.left ?? 0];
      });
      expect(controlLeft).toBeGreaterThan(copyLeft + 100);
      expect(
        await page
          .locator('.page-content')
          .evaluate((element) => element.scrollWidth <= element.clientWidth),
      ).toBe(true);
      await page
        .getByRole('button', { name: language === 'en-US' ? 'General' : '常规', exact: true })
        .click();
    }
  }
  await page.screenshot({ path: testInfo.outputPath('settings-wrapped-english.png') });
});

test('LAN access requires confirmation and shows the restarted service address', async ({
  page,
}) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '服务未连接' }).click();
  const service = page.getByRole('dialog', { name: '本地服务' });
  await service.getByRole('button', { name: '启动服务' }).click();
  await service.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '常规', exact: true }).click();

  const lan = page.getByRole('switch', { name: '局域网访问' });
  await expect(lan).not.toBeChecked();
  await lan.click();
  const confirm = page.getByRole('alertdialog', { name: '开启局域网访问？' });
  await expect(confirm).toHaveText(/更改此设置会重启本地服务，正在执行的编辑任务会被取消。/);
  await expect(confirm).not.toContainText('服务没有用户身份验证');
  await confirm.getByRole('button', { name: '开启' }).click();
  await expect(lan).toBeChecked();
  await expect(page.getByRole('region', { name: '行为' }).locator('code')).toHaveText(
    'http://192.168.1.20:3212',
  );

  await lan.click();
  const disable = page.getByRole('alertdialog', { name: '关闭局域网访问？' });
  await expect(disable).toContainText(
    '其他局域网设备将无法再打开乐谱。更改此设置会重启本地服务，正在执行的编辑任务会被取消。',
  );
  await disable.getByRole('button', { name: '取消' }).click();
  await expect(lan).toBeChecked();
});

test('starts and cancels the Audiveris download independently', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '乐谱识别' }).click();
  const toggle = page.getByRole('switch', { name: '启用 Audiveris 本地服务' });
  await expect(page.getByText('启用后将下载 Audiveris 5.11.0，安装包约 85 MB。')).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('下载中…25%')).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('下载中…25%')).toHaveCount(0);
  await toggle.click();
  await expect(page.getByText('下载中…25%')).toBeVisible();
});

test('updates an installed Audiveris only when requested', async ({ page }, testInfo) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '乐谱识别' }).click();
  await page.evaluate(() => {
    type Bridge = { invoke: (command: string, args?: unknown) => Promise<unknown> };
    const bridge = (window as unknown as { __TAURI_INTERNALS__: Bridge }).__TAURI_INTERNALS__;
    const original = bridge.invoke;
    let updating = false;
    bridge.invoke = async (command, args) => {
      if (command === 'management_audiveris_update') {
        updating = true;
        return null;
      }
      if (command === 'management_audiveris_install_status')
        return {
          supported: true,
          installed: true,
          installedVersion: '5.11.0',
          targetVersion: '5.12.0',
          updateAvailable: true,
          downloading: updating,
          progress: updating ? 25 : 0,
          error: null,
        };
      return original(command, args);
    };
  });
  const update = page.getByRole('button', { name: '更新', exact: true });
  await expect(update).toBeVisible();
  await expect(page.getByText('Audiveris 5.11.0 已下载到本地。可更新至 5.12.0。')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('audiveris-update.png') });
  await expect(page.getByText('下载中…25%')).toHaveCount(0);
  await update.click();
  await expect(page.getByText('下载中…25%')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('audiveris-updating.png') });
  await expect(update).toHaveCount(0);
});

test('updates each OCR language only when requested', async ({ page }, testInfo) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '乐谱识别' }).click();
  await page.getByRole('switch', { name: '启用 Audiveris 本地服务' }).click();
  await page.evaluate(() => {
    type Bridge = { invoke: (command: string, args?: { language?: string }) => Promise<unknown> };
    const bridge = (window as unknown as { __TAURI_INTERNALS__: Bridge }).__TAURI_INTERNALS__;
    const original = bridge.invoke;
    let updating: string | null = null;
    bridge.invoke = async (command, args) => {
      if (command === 'management_audiveris_language_update') {
        updating = args?.language ?? null;
        return null;
      }
      if (command === 'management_audiveris_languages_status')
        return ['eng', 'chi_sim'].map((language) => ({
          language,
          enabled: language === 'eng',
          installed: true,
          installedVersion: '4.1.0',
          targetVersion: '4.2.0',
          updateAvailable: true,
          downloading: updating === language,
          progress: updating === language ? 40 : 0,
          error: null,
        }));
      return original(command, args);
    };
  });
  const english = page.getByRole('button', { name: '更新英文识别数据' });
  const chinese = page.getByRole('button', { name: '更新简体中文识别数据' });
  await expect(english).toBeVisible();
  await expect(chinese).toBeVisible();
  await expect(page.getByText(/版本：4.1.0（已下载），可更新至 4.2.0。/)).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath('ocr-updates.png') });
  await english.click();
  await expect(page.getByText('下载中…40%')).toHaveCount(1);
  await expect(english).toHaveCount(0);
  await expect(chinese).toBeVisible();
  await expect(page.getByRole('switch', { name: '英文识别' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByRole('switch', { name: '简体中文识别' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
});

test('downloads and cancels OCR languages independently', async ({ page }, testInfo) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '乐谱识别' }).click();
  await page.getByRole('switch', { name: '启用 Audiveris 本地服务' }).click();
  const english = page.getByRole('switch', { name: '英文识别' });
  const chinese = page.getByRole('switch', { name: '简体中文识别' });
  await english.click();
  await expect(english).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('下载中…40%')).toHaveCount(1);
  await chinese.click();
  await expect(chinese).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('下载中…40%')).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath('audiveris-languages.png') });
  await english.click();
  await expect(english).toHaveAttribute('aria-checked', 'false');
  await expect(chinese).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('下载中…40%')).toHaveCount(1);
});

test('score recognition settings save a masked key and survive ordinary preference saves', async ({
  page,
}) => {
  await mockManagement(page, { ossiaOmrProvider: 'ossia' });
  await page.goto('/main.html');
  await page.getByRole('button', { name: '常规', exact: true }).click();

  await expect(page.getByRole('switch', { name: '启用 Ossia OMR 识别服务' })).toHaveCount(0);
  await page.getByRole('button', { name: '乐谱识别' }).click();
  const omr = page
    .locator('.settings-group')
    .filter({ has: page.getByRole('switch', { name: '启用 Ossia OMR 识别服务' }) });
  await expect(omr.locator('.settings-row')).toHaveCount(1);
  await expect(omr.getByRole('group', { name: '服务提供方' })).toHaveCount(0);
  await expect(omr.getByLabel('访问密钥')).toHaveCount(0);
  const enabled = omr.getByRole('switch', { name: '启用 Ossia OMR 识别服务' });
  await expect(enabled).toHaveAttribute('aria-checked', 'false');
  await enabled.click();
  await expect(enabled).toHaveAttribute('aria-checked', 'true');
  await enabled.click();
  await expect(enabled).toHaveAttribute('aria-checked', 'false');
  await enabled.click();
  await expect(enabled).toHaveAttribute('aria-checked', 'true');
  await expect(omr.getByRole('group', { name: '服务提供方' })).toBeVisible();
  await omr.getByRole('link', { name: '在 GitHub 查看自部署文档' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as Window & { openedLinks?: string[] }).openedLinks))
    .toContain('https://github.com/micooz/ossia/blob/main/packages/ossia-api/deploy/README.md');
  await expect(omr.getByLabel('服务地址')).toHaveCount(0);
  await expect(omr.getByLabel('访问密钥')).toHaveAttribute('placeholder', '访问密钥');
  const center = (locator: Locator) =>
    locator.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return box.top + box.height / 2;
    });
  const keyCenter = await center(omr.getByLabel('访问密钥'));
  const saveCenter = await center(omr.getByRole('button', { name: '保存', exact: true }));
  expect(Math.abs(keyCenter - saveCenter)).toBeLessThan(2);
  await omr.getByLabel('访问密钥').fill('ossia-token');
  await omr.getByRole('button', { name: '保存', exact: true }).click();

  await expect(omr.getByLabel('访问密钥')).toHaveCount(0);
  await expect(omr.locator('code').last()).toHaveText('••••••••oken');
  await expect(omr.getByRole('button', { name: '移除' })).toBeVisible();
  await expect(page.getByText('乐谱识别设置已保存')).toHaveCount(0);

  await page.getByRole('button', { name: '常规', exact: true }).click();
  await page
    .getByRole('group', { name: '颜色主题' })
    .getByRole('button', { name: '浅色', exact: true })
    .click();
  await page.getByRole('button', { name: '乐谱识别' }).click();
  await expect(omr.locator('code').last()).toHaveText('••••••••oken');

  await omr.getByRole('button', { name: '自定义' }).click();
  await expect(omr.locator('.settings-row')).toHaveCount(4);
  await expect(omr.getByLabel('服务地址')).toBeVisible();
  const omrSaves = () =>
    page.evaluate(
      () =>
        (window as Window & { managementCommands?: string[] }).managementCommands?.filter(
          (command) => command === 'management_ossia_omr_settings_set',
        ).length ?? 0,
    );
  const address = omr.getByLabel('服务地址');
  await address.fill('https://omr.example.com/omr');
  const savesBeforeBlur = await omrSaves();
  await address.press('Tab');
  await expect.poll(omrSaves).toBeGreaterThan(savesBeforeBlur);
  await omr.getByLabel('访问密钥').fill('custom1234');
  await omr.getByRole('button', { name: '保存', exact: true }).click();
  await expect(omr.locator('code').last()).toHaveText('••••••••1234');
  await expect(omr.getByLabel('服务地址')).toHaveValue('https://omr.example.com/omr');

  await enabled.click();
  await expect(enabled).toHaveAttribute('aria-checked', 'false');
  await expect(omr.locator('.settings-row')).toHaveCount(1);
  await expect(omr.getByLabel('服务地址')).toHaveCount(0);
  await expect(omr.locator('code')).toHaveCount(0);
  await enabled.click();
  await expect(enabled).toHaveAttribute('aria-checked', 'true');
  await expect(omr.getByLabel('服务地址')).toHaveValue('https://omr.example.com/omr');
  await expect(omr.locator('code').last()).toHaveText('••••••••1234');

  await omr.getByRole('button', { name: '移除' }).click();
  await expect(omr.locator('code')).toHaveCount(0);
  await expect(omr.getByLabel('访问密钥')).toBeVisible();
  await expect(omr.getByLabel('服务地址')).toHaveValue('https://omr.example.com/omr');
  await expect(page.getByText('访问密钥已清除')).toHaveCount(0);

  await address.fill('');
  const savesBeforeClear = await omrSaves();
  await address.press('Tab');
  await expect.poll(omrSaves).toBeGreaterThan(savesBeforeClear);
  await expect(address).toHaveValue('');
  await expect(omr.getByText('请填写服务器地址。')).toHaveCount(0);

  await omr.getByRole('button', { name: 'Ossia OMR' }).click();
  await expect(omr.getByLabel('服务地址')).toHaveCount(0);
  await expect(omr.locator('code').last()).toHaveText('••••••••oken');
});

test('new recognition settings default to custom service', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '常规', exact: true }).click();
  await expect(page.getByRole('switch', { name: '启用 Ossia OMR 识别服务' })).toHaveCount(0);
  await page.getByRole('button', { name: '乐谱识别' }).click();
  await expect(page.getByRole('heading', { name: '乐谱识别', exact: true })).toBeVisible();
  await expect(
    page.getByText('OMR 是可选的，没有配置时，Agent 将使用自身能力识别乐谱，可能需要更长时间。'),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '乐谱识别', exact: true })).toBeVisible();
  const omr = page
    .locator('.settings-group')
    .filter({ has: page.getByRole('switch', { name: '启用 Ossia OMR 识别服务' }) });
  const enabled = omr.getByRole('switch', { name: '启用 Ossia OMR 识别服务' });
  await expect(enabled).not.toBeChecked();
  await enabled.click();
  await expect(enabled).toBeChecked();
  await expect(omr.getByRole('button', { name: '自定义' })).toHaveAttribute('aria-pressed', 'true');
  await expect(omr.getByLabel('服务地址')).toHaveValue('');
  await expect(omr.getByLabel('访问密钥')).toHaveValue('');
});

test('audio model download is explicit and can be cancelled', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '音频转谱', exact: true }).click();
  await expect(page.getByRole('link', { name: '在 GitHub 上查看 MuScriptor' })).toHaveAttribute(
    'href',
    'https://github.com/muscriptor/muscriptor',
  );
  const enabled = page.getByRole('switch', { name: '启用 MuScriptor 本地服务' });
  const models = page.getByRole('combobox', { name: '选择模型' });
  await expect(models).toHaveCount(0);
  await enabled.click();
  await expect(models).toHaveValue('medium-int4');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await models.selectOption('small-fp32');
  await expect(page.getByText(/来源：unifolia\/muscriptor-small-onnx/)).toBeVisible();
  await expect(page.getByText('需额外下载：393 MiB')).toBeVisible();
  await expect(page.getByRole('link', { name: '查看上游使用条件' })).toHaveAttribute(
    'href',
    'https://huggingface.co/MuScriptor/muscriptor-medium',
  );
  await expect(page.getByRole('link', { name: '查看模型来源' })).toHaveAttribute(
    'href',
    'https://huggingface.co/unifolia/muscriptor-small-onnx',
  );
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await page.getByRole('button', { name: '下载', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  await expect(page.getByRole('progressbar')).toHaveText('40%');
  await models.selectOption('medium-int4');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await page.getByRole('button', { name: '下载', exact: true }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  await page.getByRole('button', { name: '取消下载' }).click();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(enabled).toBeChecked();
  await models.selectOption('medium-fp16');
  await page.setViewportSize({ width: 650, height: 720 });
  await expect
    .poll(() => models.evaluate((group) => group.scrollWidth <= group.clientWidth))
    .toBe(true);
  await enabled.click();
  await expect(models).toHaveCount(0);
});

test('installed audio models are marked in the selector', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.evaluate(() => {
    const bridge = (
      window as unknown as {
        __TAURI_INTERNALS__: { invoke: (command: string, args?: unknown) => Promise<unknown> };
      }
    ).__TAURI_INTERNALS__;
    const invoke = bridge.invoke;
    bridge.invoke = async (command, args) => {
      const result = await invoke(command, args);
      if (command === 'management_muscriptor_status') {
        const status = result as { model: string };
        return {
          ...status,
          installed: status.model === 'small-fp32',
          installedModels: ['small-fp32'],
        };
      }
      return result;
    };
  });
  await page.getByRole('button', { name: '音频转谱', exact: true }).click();
  await page.getByRole('switch', { name: '启用 MuScriptor 本地服务' }).click();
  const selector = page.getByRole('combobox', { name: '选择模型' });
  await expect(selector.getByRole('option', { name: 'Small FP32（已安装）' })).toHaveCount(1);
  await selector.selectOption('small-fp32');
  await expect(page.getByText('模型大小：393 MiB')).toBeVisible();
  await expect(page.locator('.audio-model-installed-dot')).toHaveCount(0);
  const layout = await selector.evaluate((element) => {
    const button = element.closest('.audio-model-controls')?.querySelector('button');
    const selectRect = element.getBoundingClientRect();
    const buttonRect = button?.getBoundingClientRect();
    return (
      buttonRect && {
        below: buttonRect.top >= selectRect.bottom,
        right: buttonRect.right - selectRect.right,
      }
    );
  });
  expect(layout?.below).toBe(true);
  expect(Math.abs(layout?.right ?? 100)).toBeLessThan(1);
  await page.getByRole('button', { name: '重新下载' }).click();
  await expect(page.getByRole('progressbar')).toHaveText('40%');
  await expect(page.getByText('模型尚未安装')).toHaveCount(0);
  await expect(page.getByText('模型已安装')).toHaveCount(0);
});

test('an older model status response does not undo a model selection', async ({ page }) => {
  await mockManagement(page);
  await page.goto('/main.html');
  await page.getByRole('button', { name: '音频转谱', exact: true }).click();
  await page.getByRole('switch', { name: '启用 MuScriptor 本地服务' }).click();
  const model = page.getByRole('combobox', { name: '选择模型' });
  await page.evaluate(() =>
    (window as Window & { holdMuscriptorStatus?: () => void }).holdMuscriptorStatus?.(),
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as Window & { muscriptorStatusHeld?: () => boolean }).muscriptorStatusHeld?.(),
      ),
    )
    .toBe(true);
  await model.selectOption('small-fp32');
  await expect(model).toHaveValue('small-fp32');
  await page.evaluate(() =>
    (window as Window & { releaseMuscriptorStatus?: () => boolean }).releaseMuscriptorStatus?.(),
  );
  await expect(model).toHaveValue('small-fp32');
});
