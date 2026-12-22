import { expect, test, type Locator, type Page } from "@playwright/test";

const SEEDED_TITLES = {
  digest: "今天，AI 圈真正值得看的 10 件事",
  aperture: "Aperture Labs 发布 Aperture-7B Long，把 128K 上下文带到端侧",
  northstar: "Northstar 开源 Agent 办公评测集，覆盖 42 类真实任务",
  sentenceTransformers: "sentence-transformers：把语义检索的召回质量先提上来",
  txtai: "txtai：用一个库串起语义索引、知识图谱与 LLM 工作流",
};

function tabLike(page: Page, name: RegExp): Locator {
  return page
    .getByRole("tab", { name })
    .or(page.getByRole("link", { name }))
    .or(page.getByRole("button", { name }))
    .filter({ visible: true })
    .first();
}

function buttonLike(page: Page, name: RegExp): Locator {
  return page
    .getByRole("button", { name })
    .or(page.getByRole("link", { name }))
    .filter({ visible: true })
    .first();
}

async function expectDemoMode(page: Page) {
  await expect(
    page.getByText(/Demo Mode|演示模式/i).filter({ visible: true }).first(),
  ).toBeVisible();
}

async function openFirstContentDetail(page: Page) {
  const contentLink = page
    .locator('a[href*="/content/"]')
    .filter({ visible: true })
    .first();

  await expect(contentLink).toBeVisible();
  await contentLink.click();
  await expect(page).toHaveURL(/\/content\/[^/?#]+/);
  await expect(page.getByRole("heading").first()).toBeVisible();
}

function stepIndicator(step: number): RegExp {
  // Accepts common progress copy such as "1 / 3", "步骤 1", "第 1 步", or "Step 1 of 3".
  return new RegExp(
    `(?:第\\s*0?${step}\\s*步|步骤\\s*0?${step}|0?${step}\\s*\\/\\s*0?3|Step\\s*0?${step}(?:\\s*(?:of|\\/)\\s*3)?)`,
    "i",
  );
}

async function readBooleanControl(control: Locator): Promise<boolean> {
  return control.evaluate((element) => {
    if (element instanceof HTMLInputElement) return element.checked;

    const ariaChecked = element.getAttribute("aria-checked");
    if (ariaChecked !== null) return ariaChecked === "true";

    const ariaPressed = element.getAttribute("aria-pressed");
    if (ariaPressed !== null) return ariaPressed === "true";

    return /已暂停|暂停中|已开启|恢复/.test(element.textContent ?? "");
  });
}

async function saveButtonNear(page: Page, control: Locator): Promise<Locator> {
  const formSave = control
    .locator("xpath=ancestor::form[1]")
    .getByRole("button", { name: /保存|Save/i })
    .filter({ visible: true })
    .first();

  if ((await formSave.count()) > 0) return formSave;

  const fallback = page
    .getByRole("button", { name: /保存设置|保存偏好|保存更改|^保存$|^Save$/i })
    .filter({ visible: true })
    .first();
  await expect(fallback).toBeVisible();
  return fallback;
}

async function saveAndWait(page: Page, button: Locator) {
  const response = page
    .waitForResponse((candidate) => !["GET", "HEAD"].includes(candidate.request().method()), {
      timeout: 5_000,
    })
    .catch(() => null);
  await button.click();
  await response;
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
  );
}

test.describe("seeded Demo Mode flows", () => {
  test("Today renders the seeded digest and opens a content detail", async ({ page }) => {
    await page.goto("/");

    await expectDemoMode(page);
    await expect(page).toHaveTitle(/AI 每日雷达|AI Pulse|今日简报|今天，AI 圈真正值得看的/);
    await expect(page.getByText("今日简报").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("今日必看").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("示例数据").filter({ visible: true }).first()).toBeVisible();
    await expect(
      page.getByText(SEEDED_TITLES.digest, { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(SEEDED_TITLES.aperture).filter({ visible: true }).first(),
    ).toBeVisible();

    await openFirstContentDetail(page);
  });

  test("Feed shows filters and seeded content, updates the query, and opens a detail", async ({
    page,
  }) => {
    await page.goto("/feed");

    await expectDemoMode(page);
    await expect(
      page.getByText(SEEDED_TITLES.aperture).filter({ visible: true }).first(),
    ).toBeVisible();

    const searchInput = page
      .getByRole("searchbox")
      .or(page.getByPlaceholder(/搜索|关键词|search/i))
      .filter({ visible: true })
      .first();

    if ((await searchInput.count()) > 0) {
      await searchInput.fill("Aperture");
      await searchInput.press("Enter");

      await expect.poll(() => new URL(page.url()).search).not.toBe("");
      await expect(
        page.getByText(SEEDED_TITLES.aperture).filter({ visible: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByText(SEEDED_TITLES.northstar).filter({ visible: true }),
      ).toHaveCount(0);
    } else {
      // Fallback for a type-filter-only feed UI.
      const projectFilter = page
        .getByRole("tab", { name: /^(?:项目|开源项目|PROJECT|Projects?)(?:\s*\d+)?$/i })
        .or(
          page.getByRole("button", {
            name: /^(?:项目|开源项目|PROJECT|Projects?)(?:\s*\d+)?$/i,
          }),
        )
        .or(
          page.getByRole("link", {
            name: /^(?:项目|开源项目|PROJECT|Projects?)(?:\s*\d+)?$/i,
          }),
        )
        .filter({ visible: true })
        .first();

      await expect(projectFilter).toBeVisible();
      await projectFilter.click();
      await expect.poll(() => new URL(page.url()).search).not.toBe("");
      await expect(
        page.getByText(SEEDED_TITLES.sentenceTransformers).filter({ visible: true }).first(),
      ).toBeVisible();
    }

    await openFirstContentDetail(page);
  });

  test("Library shows saved/read-later state and uses tabs and/or accessible state actions", async ({
    page,
  }) => {
    await page.goto("/library");

    await expect(
      page.getByText(/收藏|书签/).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(/稍后读|稍后再读/).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(SEEDED_TITLES.txtai).filter({ visible: true }).first()).toBeVisible();

    const readLaterTab = page
      .getByRole("tab", { name: /稍后读|稍后再读/ })
      .filter({ visible: true })
      .first();
    if ((await readLaterTab.count()) > 0) {
      await readLaterTab.click();
      await expect(
        page.getByText(SEEDED_TITLES.sentenceTransformers).filter({ visible: true }).first(),
      ).toBeVisible();

      const savedTab = page
        .getByRole("tab", { name: /收藏|书签/ })
        .filter({ visible: true })
        .first();
      await expect(savedTab).toBeVisible();
      await savedTab.click();
      await expect(
        page.getByText(SEEDED_TITLES.txtai).filter({ visible: true }).first(),
      ).toBeVisible();
    }

    // Toggle the first unread bookmark in place, then restore it so the seeded
    // state remains idempotent for later runs.
    const markRead = page
      .getByRole("button", { name: /标记为已读/ })
      .filter({ visible: true })
      .first();

    await expect(markRead).toBeVisible();
    await markRead.click();
    const markUnread = page
      .getByRole("button", { name: /标记为未读/ })
      .filter({ visible: true })
      .first();
    await expect(markUnread).toBeVisible();
    await markUnread.click();
    await expect(
      page.getByRole("button", { name: /标记为已读/ }).filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test("Settings shows preference sections and persists the paused toggle across reload", async ({
    page,
  }) => {
    await page.goto("/settings");

    await expect(page.locator("main")).toHaveCount(1);

    await expect(
      page.getByText(/关注方向|关注与解读|你关心什么/).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(/投递|推送|通知/).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(/集成|API Key|密钥|模型服务|LLM/i).filter({ visible: true }).first(),
    ).toBeVisible();

    const pauseControl = page
      .getByRole("switch", { name: /暂停/ })
      .or(page.getByRole("checkbox", { name: /暂停/ }))
      .or(page.getByRole("button", { name: /暂停/ }))
      .or(page.getByLabel(/暂停/))
      .filter({ visible: true })
      .first();
    await expect(pauseControl).toBeVisible();

    const initial = await readBooleanControl(pauseControl);
    const toggled = !initial;

    await pauseControl.click();
    await expect.poll(() => readBooleanControl(pauseControl)).toBe(toggled);

    await saveAndWait(page, await saveButtonNear(page, pauseControl));
    await page.reload();

    const pauseAfterReload = page
      .getByRole("switch", { name: /暂停/ })
      .or(page.getByRole("checkbox", { name: /暂停/ }))
      .or(page.getByRole("button", { name: /暂停/ }))
      .or(page.getByLabel(/暂停/))
      .filter({ visible: true })
      .first();
    await expect(pauseAfterReload).toBeVisible();
    await expect.poll(() => readBooleanControl(pauseAfterReload)).toBe(toggled);

    // Restore seed-like state so this stateful flow does not affect later runs.
    await pauseAfterReload.click();
    await expect.poll(() => readBooleanControl(pauseAfterReload)).toBe(initial);
    await saveAndWait(page, await saveButtonNear(page, pauseAfterReload));
  });

  test("Admin opens Duplicate and Pending tabs and shows the seeded pending item", async ({
    page,
  }) => {
    await page.goto("/admin");

    await expect(page.locator("main")).toHaveCount(1);

    const duplicatesTab = tabLike(page, /^重复内容(?:\s*[\(\（]?\d+[\)\）]?)?$/);
    const pendingTab = tabLike(page, /^待确认(?:\s*[\(\（]?\d+[\)\）]?)?$/);

    await expect(duplicatesTab).toBeVisible();
    await expect(pendingTab).toBeVisible();

    await duplicatesTab.click();
    await expect(duplicatesTab).toBeVisible();

    await pendingTab.click();
    await expect(
      page
        .getByText(/监管机构就通用模型透明度模板征求意见/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
  });

  test("Feedback shows the profile and updates then restores recommendation posture", async ({
    page,
  }) => {
    await page.goto("/feedback");

    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.getByText("兴趣画像").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("三类内容配比").filter({ visible: true }).first()).toBeVisible();

    const practical = page.getByRole("button", { name: /更实战/ }).filter({ visible: true }).first();
    await expect(practical).toBeEnabled();
    await practical.click();
    await expect(practical).toHaveAttribute("aria-pressed", "true");

    const balanced = page.getByRole("button", { name: /恢复均衡/ }).filter({ visible: true }).first();
    await balanced.click();
    await expect(balanced).toHaveAttribute("aria-pressed", "true");

    // Restore the exact seeded ratio shown in the Demo fixture.
    await page.request.patch("/api/preferences", {
      data: {
        explainDepth: "BALANCED",
        lessNews: false,
        typeRatios: { EVENT: 0.38, PROJECT: 0.34, TIP: 0.28 },
      },
    });
  });
  test("Onboarding presents a three-step flow and can advance and go back without finishing", async ({
    page,
  }) => {
    await page.goto("/onboarding");

    const firstStep = page.getByText(stepIndicator(1)).filter({ visible: true }).first();
    const restart = buttonLike(page, /重新开始|重新引导|重新配置|重新设置|Restart/i);

    await expect(firstStep.or(restart)).toBeVisible();
    if (!(await firstStep.isVisible()) && (await restart.isVisible())) {
      // The seed user is already onboarded; reopen the wizard only when a safe restart control exists.
      await restart.click();
    }
    await expect(firstStep).toBeVisible();

    const next = buttonLike(page, /下一步|继续|Next/i);
    await expect(next).toBeVisible();
    await next.click();
    await expect(page.getByText(stepIndicator(2)).filter({ visible: true }).first()).toBeVisible();

    const back = buttonLike(page, /上一步|返回|Back/i);
    await expect(back).toBeVisible();
    await back.click();
    await expect(page.getByText(stepIndicator(1)).filter({ visible: true }).first()).toBeVisible();

    // Deliberately stop here: finishing onboarding persists onboardingComplete in the seeded database.
  });
});

test.describe("mobile Today view", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("has no horizontal overflow and opens navigation from the mobile menu", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("今日简报").filter({ visible: true }).first()).toBeVisible();
    await expect.poll(() => horizontalOverflow(page)).toBeLessThanOrEqual(1);

    const menuButton = page
      .getByRole("button", { name: /菜单|导航|menu/i })
      .filter({ visible: true })
      .first();
    await expect(menuButton).toBeVisible();
    await menuButton.click();

    const expanded = await menuButton.getAttribute("aria-expanded");
    if (expanded !== null) {
      await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    }

    const settingsLink = page
      .getByRole("link", { name: /设置|Settings/i })
      .filter({ visible: true })
      .first();
    const mobileNav = page
      .getByRole("navigation")
      .filter({ visible: true })
      .filter({ has: page.getByRole("link", { name: /设置|Settings/i }) })
      .first();

    await expect(mobileNav).toBeVisible();
    await expect(settingsLink).toBeVisible();
    await expect(
      mobileNav
        .getByRole("link", { name: /今日|日报|Today/i })
        .filter({ visible: true })
        .first(),
    ).toBeVisible();

    await expect.poll(() => horizontalOverflow(page)).toBeLessThanOrEqual(1);
  });
});
