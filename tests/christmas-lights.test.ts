import { afterEach, describe, expect, it, vi } from "vitest";
import { definePreset } from "../src/core/definitions";
import { bunting, pakistanFlag } from "../src/effects/bunting";
import { christmasLights } from "../src/effects/christmas-lights";
import { computeEmptySpans } from "../src/effects/internal/attached-band";
import { stringLights } from "../src/effects/string-lights";
import { createChristmasLightsPreset } from "../src/presets/christmas-lights";
import { zeenat } from "../src/vanilla";

function mockRect(
  element: Element,
  rect: { left: number; right: number; top: number; bottom: number },
) {
  const bounds = {
    ...rect,
    width: Math.max(0, rect.right - rect.left),
    height: Math.max(0, rect.bottom - rect.top),
    x: rect.left,
    y: rect.top,
    toJSON: () => bounds,
  } as DOMRect;
  return vi.spyOn(element, "getBoundingClientRect").mockReturnValue(bounds);
}

afterEach(() => vi.restoreAllMocks());

describe("computeEmptySpans", () => {
  it("skips obstacles and narrow inter-object gaps", () => {
    const spans = computeEmptySpans(
      1440,
      [
        { start: 486, end: 954 },
        { start: 1290, end: 1344 },
        { start: 1352, end: 1418 },
      ],
      84,
    );
    expect(spans).toEqual([
      { start: 0, end: 486 },
      { start: 954, end: 1290 },
    ]);
  });

  it("returns empty when obstacles fill the whole band", () => {
    expect(computeEmptySpans(320, [{ start: 20, end: 290 }], 84)).toEqual([]);
  });
});

describe("christmasLights and attached widget skipping", () => {
  it("mounts christmasLights with bulbs, stars, baubles, and cleans up", () => {
    const controller = zeenat({
      preset: "christmas-lights",
      seed: 2026,
    });

    const svg = document.querySelector<SVGSVGElement>(
      "[data-zeenat-christmas-lights]",
    );
    expect(svg).not.toBeNull();
    expect(
      svg?.querySelectorAll("[data-zeenat-christmas-bulb]").length,
    ).toBeGreaterThan(0);
    expect(
      svg?.querySelectorAll("[data-zeenat-christmas-star]").length,
    ).toBeGreaterThan(0);
    expect(
      svg?.querySelectorAll("[data-zeenat-christmas-bauble]").length,
    ).toBeGreaterThan(0);
    expect(controller.getDiagnostics().domNodes).toBeLessThan(150);

    controller.destroy();
    expect(document.querySelector("[data-zeenat-root]")).toBeNull();
  });

  it("renders static lights with zero animations in reduced motion", () => {
    const controller = zeenat({
      preset: createChristmasLightsPreset({ accents: false }),
      motion: "reduced",
      intensity: "high",
    });

    const diagnostics = controller.getDiagnostics();
    expect(diagnostics.motion).toBe("reduced");
    expect(diagnostics.animations).toBe(0);
    expect(
      document.querySelectorAll("[data-zeenat-christmas-bulb]").length,
    ).toBeGreaterThan(0);
    controller.destroy();
  });

  it("skips a centered search bar and right-side widgets, and skips narrow gaps between objects", () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1440,
    });
    const header = document.createElement("header");
    const search = document.createElement("input");
    search.type = "search";
    const lensBtn = document.createElement("button");
    const avatarBtn = document.createElement("button");
    header.append(search, lensBtn, avatarBtn);
    document.body.append(header);

    mockRect(header, { left: 0, right: 1440, top: 0, bottom: 64 });
    mockRect(search, { left: 480, right: 960, top: 14, bottom: 52 });
    mockRect(lensBtn, { left: 1300, right: 1336, top: 16, bottom: 52 });
    mockRect(avatarBtn, { left: 1352, right: 1396, top: 14, bottom: 54 });

    const controller = zeenat({
      preset: "christmas-lights",
      attach: "header",
      motion: "reduced",
    });

    const spans = [
      ...document.querySelectorAll<SVGGElement>("[data-zeenat-span]"),
    ].map((el) => ({
      start: Number(el.dataset.zeenatSpanStart),
      end: Number(el.dataset.zeenatSpanEnd),
    }));

    expect(spans).toEqual([
      { start: 0, end: 466 },
      { start: 974, end: 1286 },
    ]);

    controller.destroy();
  });

  it("updates spans dynamically when widgets appear or resize and stops observing on destroy", async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1200,
    });
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const controller = zeenat({
      preset: "christmas-lights",
      motion: "reduced",
    });

    expect(document.querySelectorAll("[data-zeenat-span]")).toHaveLength(1);

    const search = document.createElement("input");
    search.type = "search";
    document.body.append(search);
    mockRect(search, { left: 400, right: 800, top: 12, bottom: 50 });

    await Promise.resolve();
    vi.advanceTimersByTime(32);

    const spans = [
      ...document.querySelectorAll<SVGGElement>("[data-zeenat-span]"),
    ].map((el) => ({
      start: Number(el.dataset.zeenatSpanStart),
      end: Number(el.dataset.zeenatSpanEnd),
    }));
    expect(spans).toEqual([
      { start: 0, end: 386 },
      { start: 814, end: 1200 },
    ]);

    controller.destroy();
    expect(disconnect).toHaveBeenCalled();
  });

  it("supports widget skipping and attachment on bunting and stringLights", () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1200,
    });
    const bar = document.createElement("div");
    bar.id = "topbar";
    const search = document.createElement("input");
    bar.append(search);
    document.body.append(bar);
    mockRect(bar, { left: 0, right: 1200, top: 0, bottom: 70 });
    mockRect(search, { left: 400, right: 800, top: 16, bottom: 52 });

    const buntingController = zeenat({
      preset: definePreset({
        id: "attached-flags",
        name: "Attached flags",
        effects: [
          bunting({
            flags: [pakistanFlag],
            attach: "#topbar",
            skipWidgets: true,
          }),
        ],
      }),
      motion: "reduced",
    });
    expect(
      document.querySelectorAll(
        "[data-zeenat-effect='bunting'] [data-zeenat-span]",
      ),
    ).toHaveLength(2);
    buntingController.destroy();

    const lightsController = zeenat({
      preset: definePreset({
        id: "attached-string-lights",
        name: "Attached string lights",
        effects: [
          stringLights({
            attach: "#topbar",
            skipWidgets: true,
          }),
        ],
      }),
      motion: "reduced",
    });
    expect(
      document.querySelectorAll(
        "[data-zeenat-effect='string-lights'] [data-zeenat-span]",
      ),
    ).toHaveLength(2);
    lightsController.destroy();
  });

  it("rejects invalid options and selectors before mounting", () => {
    expect(() => christmasLights({ colors: [] })).toThrow(/valid color/);
    expect(() => christmasLights({ ornamentColors: [] })).toThrow(
      /valid color/,
    );
    expect(() => christmasLights({ attach: "   " })).toThrow(/attach must be/);
    expect(() => christmasLights({ minSpan: 0 })).toThrow(/minSpan must be/);
    expect(() => zeenat({ preset: "christmas-lights", attach: "[" })).toThrow(
      /attach must be/,
    );
    expect(() =>
      zeenat({ preset: "christmas-lights", skipWidgets: "[" }),
    ).toThrow(/skipWidgets must be/);
    expect(document.querySelector("[data-zeenat-root]")).toBeNull();
  });
});
