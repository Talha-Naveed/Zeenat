import { definePreset } from "../core/definitions";
import {
  christmasLights,
  type ChristmasLightsOptions,
} from "../effects/christmas-lights";
import { sparkles, type SparklesOptions } from "../effects/sparkles";

export interface ChristmasLightsPresetOptions {
  readonly lights?: ChristmasLightsOptions | false;
  readonly accents?: SparklesOptions | false;
}

export function createChristmasLightsPreset(
  options: ChristmasLightsPresetOptions = {},
) {
  return definePreset({
    id: "christmas-lights",
    name: "Christmas Lights",
    description:
      "Warm Christmas light bunting with glowing stars, glossy baubles, and widget-skipping placement.",
    tags: ["christmas", "lights", "bunting", "holiday"],
    occasion: "Christmas",
    author: "Zeenat.js contributors",
    effects: [
      ...(options.accents === false
        ? []
        : [
            sparkles({
              colors: ["#fde68a", "#fbbf24", "#fff7ed"],
              count: 14,
              shape: "circle",
              opacity: 0.28,
              maxY: 0.65,
              ...options.accents,
            }),
          ]),
      ...(options.lights === false
        ? []
        : [
            christmasLights({
              ...options.lights,
            }),
          ]),
    ],
  });
}

export const christmasLightsPreset = createChristmasLightsPreset();
