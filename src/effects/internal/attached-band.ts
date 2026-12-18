import { validateSelector } from "../../core/navbar";
import { ZeenatError } from "../../shared/errors";
import type { CleanupFunction, EffectContext } from "../../shared/types";

export interface BandSpan {
  readonly start: number;
  readonly end: number;
}

export interface AttachedBandLayout {
  readonly visible: boolean;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly spans: readonly BandSpan[];
}

export interface AttachedBandConfig {
  readonly position: "top" | "bottom";
  readonly depth: number;
  readonly attach?: string;
  readonly skipWidgets: boolean | "auto" | string;
  readonly widgetPadding?: number;
  readonly minSpan?: number;
  readonly followNavbar?: boolean;
}

export interface AttachedBandUserOptions {
  readonly attach?: string;
  readonly skipWidgets?: boolean | "auto" | string;
  readonly widgetPadding?: number;
  readonly minSpan?: number;
}

const AUTO_NAV = 'header, nav, [role="banner"], [role="navigation"]';
const CONTENT_ANCESTOR =
  'main, article, section, aside, footer, [role="main"], [role="complementary"], [role="contentinfo"], [role="dialog"]';
const AUTO_WIDGETS =
  'a[href],button,input,select,textarea,summary,img,svg,video,canvas,picture,[role="button"],[role="link"],[role="search"],[role="searchbox"],[role="textbox"],[role="combobox"],[role="menuitem"],[role="tab"],[contenteditable]:not([contenteditable="false"]),[data-zeenat-avoid],[data-zeenat-widget]';
const HEADINGS = 'h1, h2, h3, [role="heading"]';
const PILL_INPUT =
  'input, textarea, select, [role="searchbox"], [role="textbox"], [role="combobox"]';
const STOP_TAGS = new Set([
  "HEADER",
  "NAV",
  "MAIN",
  "SECTION",
  "ARTICLE",
  "ASIDE",
  "FOOTER",
  "BODY",
  "HTML",
]);
const MOTION_EVENTS = [
  "transitionrun",
  "transitionend",
  "transitioncancel",
  "animationstart",
  "animationend",
  "animationcancel",
];

export function validateAttachedBandOptions(
  effectName: string,
  options: AttachedBandUserOptions,
): void {
  if (
    options.attach !== undefined &&
    (typeof options.attach !== "string" || !options.attach.trim())
  ) {
    throw new ZeenatError(
      `${effectName} attach must be "auto" or a valid CSS selector.`,
    );
  }
  if (typeof options.skipWidgets === "string" && !options.skipWidgets.trim()) {
    throw new ZeenatError(
      `${effectName} skipWidgets must be a boolean, "auto", or a valid CSS selector.`,
    );
  }
  if (
    options.widgetPadding !== undefined &&
    (!Number.isFinite(options.widgetPadding) || options.widgetPadding < 0)
  ) {
    throw new ZeenatError(
      `${effectName} widgetPadding must be a non-negative finite number.`,
    );
  }
  if (
    options.minSpan !== undefined &&
    (!Number.isFinite(options.minSpan) || options.minSpan <= 0)
  ) {
    throw new ZeenatError(
      `${effectName} minSpan must be a positive finite number.`,
    );
  }
}

export function observeAttachedBand(
  context: EffectContext,
  config: AttachedBandConfig,
  onLayout: (layout: AttachedBandLayout) => void,
): CleanupFunction {
  const document = context.layer.ownerDocument;
  const view = document.defaultView!;
  const attachSel = config.attach?.trim();
  const skipSel =
    typeof config.skipWidgets === "string" && config.skipWidgets !== "auto"
      ? config.skipWidgets.trim()
      : undefined;

  if (attachSel && attachSel !== "auto") {
    validateSelector(
      document,
      attachSel,
      'attach must be "auto" or a valid CSS selector.',
    );
  }
  if (skipSel) {
    validateSelector(
      document,
      skipSel,
      'skipWidgets must be a boolean, "auto", or a valid CSS selector.',
    );
  }

  const padding = Math.max(0, config.widgetPadding ?? 14);
  const minSpan = Math.max(24, config.minSpan ?? 84);
  const observeDom = Boolean(attachSel) || config.skipWidgets !== false;
  const hiddenLayout = (left = 0, top = 0, width = 0): AttachedBandLayout => ({
    visible: false,
    left,
    top,
    width,
    height: config.depth,
    spans: [],
  });

  let disposed = false;
  let frame: number | null = null;
  let previous: AttachedBandLayout | null = null;
  let observedTarget: Element | null = null;

  const browser = view as Window & typeof globalThis;
  const resizeObserver = browser.ResizeObserver
    ? new browser.ResizeObserver(() => queue())
    : undefined;
  resizeObserver?.observe(document.documentElement);

  const queue = () => {
    if (disposed || frame !== null || document.visibilityState === "hidden")
      return;
    frame = view.requestAnimationFrame(update);
  };

  function resolveTarget(vw: number, vh: number): Element | null {
    if (!attachSel) return null;
    if (attachSel !== "auto") {
      return (
        [...document.querySelectorAll(attachSel)].find(
          (el) => !el.closest("[data-zeenat-root]"),
        ) ?? null
      );
    }
    for (const el of document.querySelectorAll(AUTO_NAV)) {
      if (el.closest("[data-zeenat-root]") || el.closest(CONTENT_ANCESTOR))
        continue;
      const r = el.getBoundingClientRect();
      if (
        r.width >= vw * 0.5 &&
        r.height > 0 &&
        r.height <= Math.min(240, vh * 0.4) &&
        r.top <= Math.min(160, vh * 0.25) &&
        r.bottom > 0
      ) {
        return el;
      }
    }
    return null;
  }

  function measure(): AttachedBandLayout {
    const vw = Math.max(
      1,
      view.innerWidth || document.documentElement.clientWidth || 1,
    );
    const vh = Math.max(
      1,
      view.innerHeight || document.documentElement.clientHeight || 1,
    );
    const hiddenCache = new Map<Element, boolean>();
    const target = resolveTarget(vw, vh);

    if (observedTarget !== target) {
      if (observedTarget) resizeObserver?.unobserve(observedTarget);
      if (target) resizeObserver?.observe(target);
      observedTarget = target;
    }

    if (attachSel && attachSel !== "auto" && !target) return hiddenLayout();

    let bandLeft = 0;
    let bandWidth = vw;
    let bandTop = 0;

    if (target) {
      if (isHidden(target, view, hiddenCache)) return hiddenLayout();
      const r = target.getBoundingClientRect();
      if (!inViewport(r, vw, vh)) return hiddenLayout();
      bandLeft = Math.max(0, r.left);
      bandWidth = Math.max(0, Math.min(vw, r.right) - bandLeft);
      bandTop = config.position === "top" ? r.top : r.bottom - config.depth;
    } else if (config.position === "bottom") {
      bandTop = Math.max(0, vh - config.depth);
    } else if (config.followNavbar) {
      const parsed = Number.parseFloat(
        context.root.style.getPropertyValue("--zeenat-navbar-bottom"),
      );
      bandTop = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }

    if (bandWidth < minSpan) return hiddenLayout(bandLeft, bandTop, bandWidth);
    if (config.skipWidgets === false) {
      return {
        visible: true,
        left: bandLeft,
        top: bandTop,
        width: bandWidth,
        height: config.depth,
        spans: [{ start: 0, end: bandWidth }],
      };
    }

    const obstacles = collectObstacles(
      document,
      view,
      target,
      skipSel,
      bandLeft,
      bandTop,
      bandWidth,
      config.depth,
      padding,
      hiddenCache,
    );
    const spans = computeEmptySpans(bandWidth, obstacles, minSpan);
    return {
      visible: spans.length > 0,
      left: bandLeft,
      top: bandTop,
      width: bandWidth,
      height: config.depth,
      spans,
    };
  }

  const commit = () => {
    const next = measure();
    if (previous && layoutsEqual(previous, next)) return;
    previous = next;
    onLayout(next);
  };

  function update() {
    frame = null;
    if (!disposed) commit();
  }

  const mutationObserver =
    observeDom && browser.MutationObserver
      ? new browser.MutationObserver((records) => {
          const onlyInternal = records.every((rec) => {
            const el =
              rec.target.nodeType === 1
                ? (rec.target as Element)
                : rec.target.parentElement;
            return el?.closest("[data-zeenat-root]");
          });
          if (!onlyInternal) queue();
        })
      : undefined;
  mutationObserver?.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      "class",
      "style",
      "hidden",
      "role",
      "id",
      "data-zeenat-avoid",
      "data-zeenat-widget",
    ],
  });

  const rootObserver =
    config.followNavbar && !attachSel && browser.MutationObserver
      ? new browser.MutationObserver(queue)
      : undefined;
  rootObserver?.observe(context.root, {
    attributes: true,
    attributeFilter: ["style"],
  });

  const onMotion = (event: Event) => {
    const t = event.target as Element | null;
    if (t?.nodeType === 1 && !t.closest("[data-zeenat-root]")) queue();
  };

  if (observeDom) {
    document.addEventListener("scroll", queue, {
      capture: true,
      passive: true,
    });
    document.addEventListener("visibilitychange", queue);
    for (const ev of MOTION_EVENTS)
      document.addEventListener(ev, onMotion, true);
  }
  const removeResize = context.onResize(commit);
  commit();

  return () => {
    disposed = true;
    if (frame !== null) view.cancelAnimationFrame(frame);
    removeResize();
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    rootObserver?.disconnect();
    if (observeDom) {
      document.removeEventListener("scroll", queue, true);
      document.removeEventListener("visibilitychange", queue);
      for (const ev of MOTION_EVENTS)
        document.removeEventListener(ev, onMotion, true);
    }
  };
}

function inViewport(r: DOMRect, vw: number, vh: number): boolean {
  return (
    r.width > 0 &&
    r.height > 0 &&
    r.bottom > 0 &&
    r.top < vh &&
    r.right > 0 &&
    r.left < vw
  );
}

function collectObstacles(
  document: Document,
  view: Window,
  target: Element | null,
  customSelector: string | undefined,
  bandLeft: number,
  bandTop: number,
  bandWidth: number,
  bandHeight: number,
  padding: number,
  hiddenCache: Map<Element, boolean>,
): BandSpan[] {
  const bandBottom = bandTop + bandHeight;
  const bandRight = bandLeft + bandWidth;
  const intervals: BandSpan[] = [];
  const pushRect = (r: DOMRect) => {
    if (
      r.width <= 0 ||
      r.height <= 0 ||
      r.bottom <= bandTop ||
      r.top >= bandBottom ||
      r.right <= bandLeft ||
      r.left >= bandRight
    )
      return;
    const start = Math.max(0, r.left - bandLeft - padding);
    const end = Math.min(bandWidth, r.right - bandLeft + padding);
    if (end > start) intervals.push({ start, end });
  };

  for (const el of document.querySelectorAll(customSelector ?? AUTO_WIDGETS)) {
    if (
      el === target ||
      el.closest("[data-zeenat-root]") ||
      (target && el.contains(target)) ||
      isHidden(el, view, hiddenCache)
    )
      continue;
    let r = el.getBoundingClientRect();
    if (
      !customSelector &&
      r.width >= bandWidth * 0.92 &&
      r.height > bandHeight * 1.5
    )
      continue;
    if (!customSelector && el.matches(PILL_INPUT)) {
      r = expandPillContainer(el, r, view, target, bandWidth);
    }
    pushRect(r);
  }

  if (!customSelector) {
    for (const h of document.querySelectorAll(HEADINGS)) {
      if (
        h === target ||
        h.closest("[data-zeenat-root]") ||
        (target && h.contains(target)) ||
        isHidden(h, view, hiddenCache)
      )
        continue;
      const hr = h.getBoundingClientRect();
      if (hr.bottom <= bandTop || hr.top >= bandBottom) continue;
      pushRect(measureTextRect(document, h) ?? hr);
    }
  }

  return intervals;
}

function expandPillContainer(
  element: Element,
  initial: DOMRect,
  view: Window,
  target: Element | null,
  bandWidth: number,
): DOMRect {
  let best = initial;
  let ancestor = element.parentElement;
  for (let depth = 0; depth < 2 && ancestor; depth += 1) {
    if (ancestor === target || STOP_TAGS.has(ancestor.tagName)) break;
    const r = ancestor.getBoundingClientRect();
    if (
      r.width <= 0 ||
      r.height <= 0 ||
      r.width > Math.min(bandWidth * 0.85, initial.width + 180) ||
      r.height > Math.max(76, initial.height + 36)
    ) {
      break;
    }
    const s = view.getComputedStyle(ancestor);
    const hasBox =
      (s.backgroundColor !== "" &&
        s.backgroundColor !== "transparent" &&
        s.backgroundColor !== "rgba(0, 0, 0, 0)") ||
      Number.parseFloat(s.borderTopWidth) > 0 ||
      Number.parseFloat(s.borderLeftWidth) > 0 ||
      (s.boxShadow !== "" && s.boxShadow !== "none");
    if (hasBox) best = r;
    ancestor = ancestor.parentElement;
  }
  return best;
}

function measureTextRect(document: Document, element: Element): DOMRect | null {
  if (typeof document.createRange !== "function") return null;
  const range = document.createRange();
  range.selectNodeContents(element);
  const r = range.getBoundingClientRect?.();
  return r && r.width > 0 && r.height > 0 ? r : null;
}

function isHidden(
  element: Element,
  view: Window,
  cache: Map<Element, boolean>,
): boolean {
  const trail: Element[] = [];
  let current: Element | null = element;
  while (current) {
    const hit = cache.get(current);
    if (hit !== undefined) {
      for (const el of trail) cache.set(el, hit);
      return hit;
    }
    trail.push(current);
    const s = view.getComputedStyle(current);
    if (
      s.display === "none" ||
      s.visibility === "hidden" ||
      s.visibility === "collapse" ||
      s.opacity === "0"
    ) {
      for (const el of trail) cache.set(el, true);
      return true;
    }
    current = current.parentElement;
  }
  for (const el of trail) cache.set(el, false);
  return false;
}

export function computeEmptySpans(
  totalWidth: number,
  obstacles: readonly BandSpan[],
  minSpan: number,
): BandSpan[] {
  if (totalWidth < minSpan) return [];
  if (obstacles.length === 0) return [{ start: 0, end: totalWidth }];

  const sorted = [...obstacles].sort((a, b) => a.start - b.start);
  const merged: BandSpan[] = [];
  for (const interval of sorted) {
    const start = Math.max(0, Math.min(totalWidth, interval.start));
    const end = Math.max(start, Math.min(totalWidth, interval.end));
    if (end <= start) continue;
    const last = merged[merged.length - 1];
    if (last && start <= last.end) {
      merged[merged.length - 1] = {
        start: last.start,
        end: Math.max(last.end, end),
      };
    } else {
      merged.push({ start, end });
    }
  }

  const spans: BandSpan[] = [];
  let cursor = 0;
  for (const blocked of merged) {
    if (blocked.start - cursor >= minSpan)
      spans.push({ start: cursor, end: blocked.start });
    cursor = Math.max(cursor, blocked.end);
  }
  if (totalWidth - cursor >= minSpan)
    spans.push({ start: cursor, end: totalWidth });
  return spans;
}

function layoutsEqual(a: AttachedBandLayout, b: AttachedBandLayout): boolean {
  if (
    a.visible !== b.visible ||
    Math.abs(a.left - b.left) > 0.5 ||
    Math.abs(a.top - b.top) > 0.5 ||
    Math.abs(a.width - b.width) > 0.5 ||
    Math.abs(a.height - b.height) > 0.5 ||
    a.spans.length !== b.spans.length
  ) {
    return false;
  }
  return a.spans.every((s, i) => {
    const o = b.spans[i]!;
    return Math.abs(s.start - o.start) <= 0.5 && Math.abs(s.end - o.end) <= 0.5;
  });
}
