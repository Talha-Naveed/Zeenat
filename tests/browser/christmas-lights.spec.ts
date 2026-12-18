import { expect, test } from "@playwright/test";

test("christmas-lights skips centered search bar, right-side widgets, and narrow inter-object gaps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    "/?scene=christmas-lights&attach=%23search-topbar&motion=reduced",
  );

  await page.evaluate(() => {
    document.querySelector(".navbar")?.remove();
    const header = document.createElement("header");
    header.id = "search-topbar";
    Object.assign(header.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "100%",
      height: "64px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "0 20px",
      background: "#0d3128",
      zIndex: "10",
    });

    const pill = document.createElement("div");
    pill.id = "search-pill";
    Object.assign(pill.style, {
      display: "flex",
      alignItems: "center",
      width: "420px",
      height: "40px",
      padding: "0 14px",
      borderRadius: "999px",
      background: "#263f38",
    });
    const input = document.createElement("input");
    input.id = "topbar-search";
    input.value = "hunger games";
    Object.assign(input.style, {
      flex: "1",
      minHeight: "28px",
      border: "0",
      background: "transparent",
      color: "#fff",
    });
    const clear = document.createElement("button");
    clear.textContent = "×";
    Object.assign(clear.style, {
      minHeight: "24px",
      padding: "2px 6px",
      border: "0",
      background: "transparent",
      color: "#fff",
    });
    pill.append(input, clear);

    const actions = document.createElement("div");
    Object.assign(actions.style, {
      position: "absolute",
      right: "20px",
      display: "flex",
      gap: "10px",
      alignItems: "center",
    });
    const lens = document.createElement("button");
    lens.id = "lens-btn";
    lens.textContent = "L";
    Object.assign(lens.style, {
      width: "36px",
      height: "36px",
      minHeight: "36px",
      padding: "0",
    });
    const avatar = document.createElement("button");
    avatar.id = "avatar-btn";
    avatar.textContent = "A";
    Object.assign(avatar.style, {
      width: "38px",
      height: "38px",
      minHeight: "38px",
      padding: "0",
      borderRadius: "999px",
    });
    actions.append(lens, avatar);

    header.append(pill, actions);
    document.body.prepend(header);
  });

  await expect
    .poll(() =>
      page.locator("[data-zeenat-christmas-lights] [data-zeenat-span]").count(),
    )
    .toBe(2);

  const layout = await page.evaluate(() => {
    const pill = document
      .getElementById("search-pill")!
      .getBoundingClientRect();
    const lens = document.getElementById("lens-btn")!.getBoundingClientRect();
    const avatar = document
      .getElementById("avatar-btn")!
      .getBoundingClientRect();
    const spans = [
      ...document.querySelectorAll<SVGGElement>(
        "[data-zeenat-christmas-lights] [data-zeenat-span]",
      ),
    ].map((el) => ({
      start: Number(el.dataset.zeenatSpanStart),
      end: Number(el.dataset.zeenatSpanEnd),
      box: el.getBoundingClientRect(),
    }));
    const bulbs = [
      ...document.querySelectorAll<SVGGElement>("[data-zeenat-christmas-bulb]"),
    ].map((el) => el.getBoundingClientRect());
    const ornaments = [
      ...document.querySelectorAll<Element>(
        "[data-zeenat-christmas-bauble], [data-zeenat-christmas-star]",
      ),
    ].map((el) => el.getBoundingClientRect());
    return { pill, lens, avatar, spans, bulbs, ornaments };
  });

  expect(layout.spans).toHaveLength(2);
  expect(layout.spans[0]!.start).toBe(0);
  expect(layout.spans[0]!.end).toBeLessThan(layout.pill.left);
  expect(layout.spans[1]!.start).toBeGreaterThan(layout.pill.right);
  expect(layout.spans[1]!.end).toBeLessThan(layout.lens.left);
  expect(layout.ornaments.length).toBeGreaterThan(0);

  for (const item of [...layout.bulbs, ...layout.ornaments]) {
    const overlapsPill =
      item.right > layout.pill.left && item.left < layout.pill.right;
    const overlapsLens =
      item.right > layout.lens.left && item.left < layout.lens.right;
    const overlapsAvatar =
      item.right > layout.avatar.left && item.left < layout.avatar.right;
    expect(overlapsPill).toBe(false);
    expect(overlapsLens).toBe(false);
    expect(overlapsAvatar).toBe(false);
  }

  // Host controls remain interactive.
  await page.locator("#topbar-search").fill("zeenat lights");
  await expect(page.locator("#topbar-search")).toHaveValue("zeenat lights");

  // On narrow mobile where side gaps shrink below minSpan, the effect skips itself.
  await page.setViewportSize({ width: 520, height: 844 });
  await expect
    .poll(() =>
      page.locator("[data-zeenat-christmas-lights] [data-zeenat-span]").count(),
    )
    .toBe(0);
});

test("attached christmas-lights follows target scroll and obeys strict CSP", async ({
  page,
}) => {
  const errors: string[] = [];
  const violations: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.addInitScript(() => {
    window.addEventListener("securitypolicyviolation", (event) => {
      document.documentElement.dataset.cspViolation = `${event.violatedDirective}:${event.blockedURI}`;
    });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/?scene=christmas-lights&attach=.navbar&motion=full");
  await page.locator(".navbar").evaluate((nav: HTMLElement) => {
    nav.style.position = "relative";
  });

  const svg = page.locator("[data-zeenat-christmas-lights]");
  await expect.poll(async () => (await svg.boundingBox())?.y).toBeCloseTo(0, 0);

  await page.evaluate(() => window.scrollTo(0, 24));
  await expect
    .poll(async () => (await svg.boundingBox())?.y)
    .toBeCloseTo(-24, 0);

  await page.evaluate(() => window.scrollTo(0, 200));
  await expect(svg).toBeHidden();

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(svg).toBeVisible();
  await expect.poll(async () => (await svg.boundingBox())?.y).toBeCloseTo(0, 0);

  const csp = await page.locator("html").getAttribute("data-csp-violation");
  if (csp) violations.push(csp);
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
});
