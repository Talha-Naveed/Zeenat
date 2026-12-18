import { defineEffect } from "../core/definitions";
import { applyStyles, createSvgElement } from "../shared/dom";
import { ZeenatError } from "../shared/errors";
import { scaleEffectCount } from "../shared/intensity";
import type { ZeenatEffect } from "../shared/types";
import {
  observeAttachedBand,
  validateAttachedBandOptions,
  type AttachedBandLayout,
  type BandSpan,
} from "./internal/attached-band";
import { colorAt, requireColors, type EffectPlacementOptions } from "./utils";

export interface ChristmasLightsOptions extends EffectPlacementOptions {
  /** Bulb colors along the wire. */
  readonly colors?: readonly string[];
  /** Hanging bauble ornament colors. */
  readonly ornamentColors?: readonly string[];
  /** Wire/cord stroke color. */
  readonly cableColor?: string;
  /** Approximate bulb spacing in CSS pixels when count is omitted. */
  readonly spacing?: number;
  /** Target total bulb count across the band when spacing is overridden. */
  readonly count?: number;
  readonly position?: "top" | "bottom";
  readonly depth?: number;
  readonly twinkle?: boolean;
  readonly sway?: boolean;
  readonly ornaments?: boolean;
  readonly stars?: boolean;
  /** Attach to a matching host element selector (or "auto" for top header/nav). */
  readonly attach?: string;
  /** Skip UI widgets/objects intersecting the band. Defaults to "auto". */
  readonly skipWidgets?: boolean | "auto" | string;
  /** Horizontal clearance in CSS pixels around each skipped widget. */
  readonly widgetPadding?: number;
  /** Minimum empty gap width in CSS pixels required to render a segment. */
  readonly minSpan?: number;
}

const DEFAULT_BULB_COLORS = ["#fff3c4", "#fde68a", "#fbbf24"] as const;
const DEFAULT_ORNAMENT_COLORS = ["#dc2626"] as const;
const DEFAULT_CABLE_COLOR = "rgb(235 200 128 / 0.72)";
const DEFAULT_CAP_COLOR = "#d4a64a";
let nextGradientId = 0;

function el<K extends keyof SVGElementTagNameMap>(
  document: Document,
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = createSvgElement(document, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

export function christmasLights(
  options: ChristmasLightsOptions = {},
): ZeenatEffect {
  const bulbColors = requireColors(
    "christmas-lights",
    options.colors ?? DEFAULT_BULB_COLORS,
  );
  const ornamentColors = requireColors(
    "christmas-lights",
    options.ornamentColors ?? DEFAULT_ORNAMENT_COLORS,
  );
  const cableColor = options.cableColor ?? DEFAULT_CABLE_COLOR;
  requireColors("christmas-lights", [cableColor]);
  validateAttachedBandOptions("christmas-lights", options);

  for (const key of ["depth", "spacing", "count"] as const) {
    const val = options[key];
    if (val !== undefined && (!Number.isFinite(val) || val <= 0)) {
      throw new ZeenatError(
        `christmas-lights ${key} must be a positive number.`,
      );
    }
  }

  return defineEffect({
    id: "christmas-lights",
    layer: options.layer ?? "top",
    ...(options.order === undefined ? {} : { order: options.order }),
    mount(context) {
      const document = context.layer.ownerDocument;
      const position = options.position ?? "top";
      const depth = Math.max(
        40,
        options.depth ?? (context.viewport.isSmall ? 60 : 78),
      );
      const showOrnaments = options.ornaments ?? true;
      const showStars = options.stars ?? true;
      const enableTwinkle =
        context.motion === "full" && (options.twinkle ?? true);
      const enableSway = context.motion === "full" && (options.sway ?? true);
      const attach = options.attach ?? context.attach;
      const skipWidgets = options.skipWidgets ?? context.skipWidgets ?? "auto";

      const svg = el(document, "svg", {
        preserveAspectRatio: "none",
        focusable: "false",
      });
      svg.dataset.zeenatChristmasLights = "";
      applyStyles(svg, {
        position: "absolute",
        left: "0",
        top: "0",
        width: "100%",
        height: `${depth}px`,
        transform: position === "bottom" ? "scaleY(-1)" : "none",
        overflow: "visible",
      });

      const defs = createSvgElement(document, "defs");
      const glowIds = bulbColors.map((color) => {
        nextGradientId += 1;
        const id = `zeenat-xmas-glow-${nextGradientId}`;
        const g = el(document, "radialGradient", { id });
        g.append(
          el(document, "stop", {
            offset: "0%",
            "stop-color": color,
            "stop-opacity": 0.95,
          }),
          el(document, "stop", {
            offset: "40%",
            "stop-color": color,
            "stop-opacity": 0.38,
          }),
          el(document, "stop", {
            offset: "100%",
            "stop-color": color,
            "stop-opacity": 0,
          }),
        );
        defs.append(g);
        return id;
      });

      nextGradientId += 1;
      const shadeId = `zeenat-xmas-shade-${nextGradientId}`;
      const shadeGrad = el(document, "radialGradient", {
        id: shadeId,
        cx: 0.33,
        cy: 0.28,
        r: 0.72,
      });
      shadeGrad.append(
        el(document, "stop", {
          offset: "0%",
          "stop-color": "#ffffff",
          "stop-opacity": 0.48,
        }),
        el(document, "stop", {
          offset: "45%",
          "stop-color": "#ffffff",
          "stop-opacity": 0,
        }),
        el(document, "stop", {
          offset: "100%",
          "stop-color": "#000000",
          "stop-opacity": 0.42,
        }),
      );
      defs.append(shadeGrad);

      const content = createSvgElement(document, "g");
      svg.append(defs, content);
      context.layer.append(svg);

      const activeAnimations: Animation[] = [];
      const clearAnimations = () => {
        for (const anim of activeAnimations.splice(0)) anim.cancel();
      };

      const render = (layout: AttachedBandLayout) => {
        clearAnimations();
        content.replaceChildren();

        if (!layout.visible || layout.spans.length === 0) {
          svg.style.display = "none";
          svg.dataset.zeenatBandSpans = "0";
          return;
        }

        svg.style.display = "block";
        svg.dataset.zeenatBandSpans = String(layout.spans.length);
        svg.setAttribute("viewBox", `0 0 ${layout.width} ${depth}`);
        applyStyles(svg, {
          left: `${layout.left}px`,
          top: `${layout.top}px`,
          width: `${layout.width}px`,
          height: `${depth}px`,
        });

        const totalSpanWidth = layout.spans.reduce(
          (sum, s) => sum + (s.end - s.start),
          0,
        );
        const totalBudget =
          options.count !== undefined
            ? scaleEffectCount(
                options.count,
                context.intensity,
                context.viewport,
                context.motion,
                4,
              )
            : undefined;

        layout.spans.forEach((span, spanIndex) => {
          const spanGroup = createSvgElement(document, "g");
          spanGroup.dataset.zeenatSpan = String(spanIndex);
          spanGroup.dataset.zeenatSpanStart = String(Math.round(span.start));
          spanGroup.dataset.zeenatSpanEnd = String(Math.round(span.end));

          renderSpan(spanGroup, span, {
            document,
            context,
            bandWidth: layout.width,
            depth,
            totalSpanWidth,
            totalBudget,
            spacing: options.spacing ?? 46,
            bulbColors,
            ornamentColors,
            cableColor,
            glowIds,
            shadeId,
            showOrnaments,
            showStars,
            enableTwinkle,
            enableSway,
            activeAnimations,
          });
          content.append(spanGroup);
        });
      };

      const stopBand = observeAttachedBand(
        context,
        {
          position,
          depth,
          ...(attach === undefined ? {} : { attach }),
          skipWidgets,
          ...(options.widgetPadding === undefined
            ? {}
            : { widgetPadding: options.widgetPadding }),
          ...(options.minSpan === undefined
            ? {}
            : { minSpan: options.minSpan }),
          followNavbar: false,
        },
        render,
      );

      return () => {
        stopBand();
        clearAnimations();
      };
    },
  });
}

interface RenderSpanParams {
  readonly document: Document;
  readonly context: Parameters<ZeenatEffect["mount"]>[0];
  readonly bandWidth: number;
  readonly depth: number;
  readonly totalSpanWidth: number;
  readonly totalBudget: number | undefined;
  readonly spacing: number;
  readonly bulbColors: readonly string[];
  readonly ornamentColors: readonly string[];
  readonly cableColor: string;
  readonly glowIds: readonly string[];
  readonly shadeId: string;
  readonly showOrnaments: boolean;
  readonly showStars: boolean;
  readonly enableTwinkle: boolean;
  readonly enableSway: boolean;
  readonly activeAnimations: Animation[];
}

function renderSpan(
  container: SVGGElement,
  span: BandSpan,
  params: RenderSpanParams,
): void {
  const { document, context, bandWidth, depth } = params;
  const spanWidth = span.end - span.start;
  const wireStartX = span.start <= 2 ? span.start - 6 : span.start;
  const wireEndX = span.end >= bandWidth - 2 ? span.end + 6 : span.end;
  const startY = 5;
  const sag = Math.min(depth * 0.42, Math.max(16, spanWidth * 0.11));
  const controlX = (wireStartX + wireEndX) / 2;
  const controlY = startY + sag * 2;

  const cable = el(document, "path", {
    d: `M ${wireStartX} ${startY} Q ${controlX} ${controlY} ${wireEndX} ${startY}`,
    fill: "none",
    stroke: params.cableColor,
    "stroke-width": 1.4,
    "stroke-linecap": "round",
    "vector-effect": "non-scaling-stroke",
  });
  cable.dataset.zeenatLightsCable = "";
  container.append(cable);

  const pointAt = (t: number) => {
    const inv = 1 - t;
    return {
      x: inv * inv * wireStartX + 2 * inv * t * controlX + t * t * wireEndX,
      y: inv * inv * startY + 2 * inv * t * controlY + t * t * startY,
    };
  };

  const baseBulbs =
    params.totalBudget !== undefined
      ? Math.max(
          3,
          Math.round(
            (params.totalBudget * spanWidth) /
              Math.max(1, params.totalSpanWidth),
          ),
        )
      : scaleEffectCount(
          Math.max(3, Math.round(spanWidth / Math.max(26, params.spacing))),
          context.intensity,
          context.viewport,
          context.motion,
          3,
        );
  const bulbCount = Math.min(18, Math.max(3, baseBulbs));
  const haloR = context.viewport.isSmall ? 6.5 : 8;
  const coreR = context.viewport.isSmall ? 2.1 : 2.6;

  for (let index = 0; index < bulbCount; index += 1) {
    const pt = pointAt(
      bulbCount === 1 ? 0.5 : 0.06 + (index / (bulbCount - 1)) * 0.88,
    );
    const bulbGroup = createSvgElement(document, "g");
    bulbGroup.dataset.zeenatChristmasBulb = "";
    bulbGroup.style.transformBox = "fill-box";
    bulbGroup.style.transformOrigin = "center";
    bulbGroup.append(
      el(document, "circle", {
        cx: pt.x,
        cy: pt.y,
        r: haloR,
        fill: `url(#${params.glowIds[index % params.glowIds.length]!})`,
      }),
      el(document, "circle", {
        cx: pt.x,
        cy: pt.y,
        r: coreR,
        fill: colorAt(params.bulbColors, index),
      }),
    );
    container.append(bulbGroup);

    if (params.enableTwinkle) {
      const anim = context.animate(
        bulbGroup,
        [
          { opacity: 0.45, transform: "scale(0.84)" },
          { opacity: 1, transform: "scale(1.12)" },
        ],
        {
          duration: context.randomBetween(1400, 2600),
          delay: context.randomBetween(-2400, 0),
          direction: "alternate",
          easing: "ease-in-out",
          iterations: Infinity,
        },
      );
      if (anim) params.activeAnimations.push(anim);
    }
  }

  if (!params.showOrnaments && !params.showStars) return;

  const pendantBase = Math.max(1, Math.min(6, Math.round(spanWidth / 100)));
  const pendantCount =
    context.motion === "reduced" ? Math.min(3, pendantBase) : pendantBase;

  for (let index = 0; index < pendantCount; index += 1) {
    const pt = pointAt(
      pendantCount === 1 ? 0.5 : 0.24 + (index / (pendantCount - 1)) * 0.52,
    );
    const available = Math.max(12, depth - pt.y - 3);
    const isBauble =
      params.showOrnaments &&
      (!params.showStars || (pendantCount === 1 ? true : index % 2 === 1));

    const anchor = el(document, "g", {
      transform: `translate(${pt.x} ${pt.y})`,
    });
    const sway = createSvgElement(document, "g");
    sway.style.transformBox = "fill-box";
    sway.style.transformOrigin = "50% 0%";
    anchor.append(sway);

    if (isBauble) {
      const radius = Math.min(
        context.viewport.isSmall ? 5.2 : 6.8,
        available * 0.28,
      );
      const threadLen = Math.min(
        context.viewport.isSmall ? 14 : 20,
        Math.max(6, available - radius * 2 - 3),
      );
      const cy = threadLen + radius + 1;
      const body = el(document, "circle", {
        cx: 0,
        cy,
        r: radius,
        fill: colorAt(params.ornamentColors, index),
      });
      body.dataset.zeenatChristmasBauble = "";

      sway.append(
        el(document, "path", {
          d: `M 0 0 V ${threadLen}`,
          stroke: params.cableColor,
          "stroke-width": 1,
        }),
        el(document, "rect", {
          x: -radius * 0.34,
          y: threadLen - 1,
          width: radius * 0.68,
          height: 2.6,
          rx: 0.8,
          fill: DEFAULT_CAP_COLOR,
        }),
        body,
        el(document, "circle", {
          cx: 0,
          cy,
          r: radius,
          fill: `url(#${params.shadeId})`,
        }),
        el(document, "ellipse", {
          cx: -radius * 0.34,
          cy: cy - radius * 0.34,
          rx: radius * 0.24,
          ry: radius * 0.14,
          transform: `rotate(-32 ${-radius * 0.34} ${cy - radius * 0.34})`,
          fill: "rgba(255, 255, 255, 0.78)",
        }),
      );
    } else if (params.showStars) {
      const starR = Math.min(
        context.viewport.isSmall ? 4.8 : 6.2,
        available * 0.28,
      );
      const threadLen = Math.min(
        context.viewport.isSmall ? 12 : 17,
        Math.max(5, available - starR * 1.4),
      );
      const starCy = threadLen + starR * 0.5;
      const ry = starR * 1.25;
      const star = el(document, "path", {
        d: `M 0 ${starCy - ry} Q 0 ${starCy} ${starR} ${starCy} Q 0 ${starCy} 0 ${starCy + ry} Q 0 ${starCy} ${-starR} ${starCy} Q 0 ${starCy} 0 ${starCy - ry} Z`,
        fill: colorAt(params.bulbColors, index),
      });
      star.dataset.zeenatChristmasStar = "";

      sway.append(
        el(document, "path", {
          d: `M 0 0 V ${threadLen}`,
          stroke: params.cableColor,
          "stroke-width": 0.9,
        }),
        el(document, "circle", {
          cx: 0,
          cy: starCy,
          r: starR * 1.45,
          fill: `url(#${params.glowIds[index % params.glowIds.length]!})`,
        }),
        star,
      );
    }

    container.append(anchor);

    if (params.enableSway) {
      const anim = context.animate(
        sway,
        [{ transform: "rotate(-2.4deg)" }, { transform: "rotate(2.4deg)" }],
        {
          duration: context.randomBetween(2400, 3600),
          delay: context.randomBetween(-2000, 0),
          direction: "alternate",
          easing: "ease-in-out",
          iterations: Infinity,
        },
      );
      if (anim) params.activeAnimations.push(anim);
    }
  }
}
