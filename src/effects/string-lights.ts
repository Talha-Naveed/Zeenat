import { defineEffect } from "../core/definitions";
import { applyStyles, createSvgElement } from "../shared/dom";
import { scaleEffectCount } from "../shared/intensity";
import type { EffectContext, ZeenatEffect } from "../shared/types";
import {
  observeAttachedBand,
  validateAttachedBandOptions,
  type AttachedBandLayout,
} from "./internal/attached-band";
import { colorAt, requireColors, type EffectPlacementOptions } from "./utils";

export interface StringLightsOptions extends EffectPlacementOptions {
  readonly colors?: readonly string[];
  readonly count?: number;
  /** Approximate bulb spacing in CSS pixels when count is omitted. */
  readonly spacing?: number;
  readonly position?: "top" | "bottom";
  readonly depth?: number;
  readonly twinkle?: boolean;
  /** Attach to a matching host element selector (or "auto" for top header/nav). */
  readonly attach?: string;
  /** Skip UI widgets/objects intersecting the band: true/"auto", a CSS selector, or false. */
  readonly skipWidgets?: boolean | "auto" | string;
  /** Horizontal clearance in CSS pixels around each skipped widget. */
  readonly widgetPadding?: number;
  /** Minimum empty gap width in CSS pixels required to render a segment. */
  readonly minSpan?: number;
}

export function stringLights(options: StringLightsOptions = {}): ZeenatEffect {
  const colors = requireColors(
    "string-lights",
    options.colors ?? ["#fbbf24", "#fef3c7", "#f97316"],
  );
  validateAttachedBandOptions("string-lights", options);
  return defineEffect({
    id: "string-lights",
    layer: options.layer ?? "top",
    ...(options.order === undefined ? {} : { order: options.order }),
    mount(context) {
      const document = context.layer.ownerDocument;
      const svg = createSvgElement(document, "svg");
      const position = options.position ?? "top";
      const depth = Math.max(
        28,
        options.depth ?? (context.viewport.isSmall ? 54 : 72),
      );
      const attach = options.attach ?? context.attach;
      const skipWidgets = options.skipWidgets ?? context.skipWidgets ?? false;
      const enableTwinkle =
        context.motion === "full" && (options.twinkle ?? true);

      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("focusable", "false");
      applyStyles(svg, {
        position: "absolute",
        left: "0",
        width: "100%",
        height: `${depth}px`,
        top: position === "top" ? "0" : "auto",
        bottom: position === "bottom" ? "0" : "auto",
        transform: position === "bottom" ? "scaleY(-1)" : "none",
        overflow: "visible",
      });
      context.layer.append(svg);

      if (attach === undefined && skipWidgets === false) {
        svg.setAttribute("viewBox", "0 0 1000 100");
        const count = scaleEffectCount(
          options.count ??
            Math.max(
              6,
              Math.round(
                context.viewport.width / Math.max(30, options.spacing ?? 78),
              ),
            ),
          context.intensity,
          context.viewport,
          context.motion,
          8,
        );
        renderLightSpan(svg, {
          document,
          context,
          colors,
          startX: -10,
          endX: 1010,
          startY: 8,
          controlY: 72,
          bulbStartX: 24,
          bulbWidth: 952,
          sagDelta: 64,
          stemLen: 7,
          bulbOffset: 11,
          bulbR: context.viewport.isSmall ? 4 : 5,
          count,
          enableTwinkle,
        });
        return;
      }

      const activeAnimations: Animation[] = [];
      const clearAnimations = () => {
        for (const anim of activeAnimations.splice(0)) anim.cancel();
      };

      const render = (layout: AttachedBandLayout) => {
        clearAnimations();
        svg.replaceChildren();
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
          bottom: "auto",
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
          const spanWidth = span.end - span.start;
          const group = createSvgElement(document, "g");
          group.dataset.zeenatSpan = String(spanIndex);
          group.dataset.zeenatSpanStart = String(Math.round(span.start));
          group.dataset.zeenatSpanEnd = String(Math.round(span.end));

          const startX = span.start <= 2 ? span.start - 6 : span.start;
          const endX = span.end >= layout.width - 2 ? span.end + 6 : span.end;
          const startY = 6;
          const sag = Math.min(depth * 0.56, Math.max(18, spanWidth * 0.14));
          const count = Math.min(
            18,
            Math.max(
              3,
              totalBudget !== undefined
                ? Math.round(
                    (totalBudget * spanWidth) / Math.max(1, totalSpanWidth),
                  )
                : scaleEffectCount(
                    Math.max(
                      3,
                      Math.round(
                        spanWidth / Math.max(30, options.spacing ?? 78),
                      ),
                    ),
                    context.intensity,
                    context.viewport,
                    context.motion,
                    3,
                  ),
            ),
          );
          renderLightSpan(group, {
            document,
            context,
            colors,
            startX,
            endX,
            startY,
            controlY: startY + sag * 2,
            bulbStartX: span.start + spanWidth * 0.08,
            bulbWidth: spanWidth * 0.84,
            sagDelta: sag * 2,
            stemLen: 6,
            bulbOffset: 9,
            bulbR: context.viewport.isSmall ? 3.8 : 4.6,
            count,
            enableTwinkle,
            activeAnimations,
          });
          svg.append(group);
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

function renderLightSpan(
  target: SVGElement,
  p: {
    readonly document: Document;
    readonly context: EffectContext;
    readonly colors: readonly string[];
    readonly startX: number;
    readonly endX: number;
    readonly startY: number;
    readonly controlY: number;
    readonly bulbStartX: number;
    readonly bulbWidth: number;
    readonly sagDelta: number;
    readonly stemLen: number;
    readonly bulbOffset: number;
    readonly bulbR: number;
    readonly count: number;
    readonly enableTwinkle: boolean;
    readonly activeAnimations?: Animation[];
  },
): void {
  const cable = createSvgElement(p.document, "path");
  cable.setAttribute(
    "d",
    `M${p.startX} ${p.startY} Q${(p.startX + p.endX) / 2} ${p.controlY} ${p.endX} ${p.startY}`,
  );
  cable.setAttribute("fill", "none");
  cable.setAttribute("stroke", "rgba(35,35,30,.64)");
  cable.setAttribute("stroke-width", "2");
  cable.setAttribute("vector-effect", "non-scaling-stroke");
  target.append(cable);

  for (let index = 0; index < p.count; index += 1) {
    const progress = p.count === 1 ? 0.5 : index / (p.count - 1);
    const x = p.bulbStartX + progress * p.bulbWidth;
    const t = Math.max(
      0,
      Math.min(1, (x - p.startX) / Math.max(1, p.endX - p.startX)),
    );
    const y = p.startY + p.sagDelta * 2 * t * (1 - t);
    const stem = createSvgElement(p.document, "path");
    stem.setAttribute("d", `M${x} ${y} v${p.stemLen}`);
    stem.setAttribute("stroke", "rgba(40,40,35,.65)");
    const bulb = createSvgElement(p.document, "circle");
    const color = colorAt(p.colors, index);
    bulb.setAttribute("cx", String(x));
    bulb.setAttribute("cy", String(y + p.bulbOffset));
    bulb.setAttribute("r", String(p.bulbR));
    bulb.setAttribute("fill", color);
    bulb.style.transformBox = "fill-box";
    bulb.style.transformOrigin = "center";
    bulb.style.filter = `drop-shadow(0 0 4px ${color})`;
    target.append(stem, bulb);
    if (p.enableTwinkle) {
      const anim = p.context.animate(
        bulb,
        [
          { opacity: 0.38, transform: "scale(.82)" },
          { opacity: 1, transform: "scale(1.06)" },
        ],
        {
          duration: p.context.randomBetween(1500, 2700),
          delay: p.context.randomBetween(-2400, 0),
          direction: "alternate",
          easing: "ease-in-out",
          iterations: Infinity,
        },
      );
      if (anim && p.activeAnimations) p.activeAnimations.push(anim);
    }
  }
}
