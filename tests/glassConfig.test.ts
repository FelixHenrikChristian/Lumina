import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_GLASS_CONFIG,
  normalizeGlassConfig,
  type GlassConfig,
} from "../src/core/models.ts";
import {
  buttonClearTint,
  cardGlassOptics,
  panelGlassOptics,
} from "../src/components/glassOptics.ts";

test("normalizeGlassConfig clamps out-of-range values and falls back to defaults", () => {
  const normalized = normalizeGlassConfig({
    tint: 1.5,
    blur: -4,
    refraction: 1.4,
    saturation: 1.8,
    dispersion: 0.35,
    cornerRadius: 60,
    pull: false,
    tempo: "quick",
  });

  assert.deepEqual(normalized, {
    tint: 1,
    blur: 0,
    refraction: 1.4,
    saturation: 1.8,
    dispersion: 0.35,
    cornerRadius: 36,
    pull: false,
    tempo: "quick",
  });

  assert.deepEqual(normalizeGlassConfig(undefined), DEFAULT_GLASS_CONFIG);
});

test("panelGlassOptics, cardGlassOptics, and buttonClearTint map GlassConfig for WebGL2 surfaces", () => {
  const glass: GlassConfig = {
    tint: 0.24,
    blur: 8,
    refraction: 1.15,
    saturation: 1.55,
    dispersion: 0.18,
    cornerRadius: 24,
    pull: true,
    tempo: "default",
  };

  assert.deepEqual(panelGlassOptics(glass), {
    refraction: 1.15,
    saturation: 1.55,
    dispersion: 0.18,
    frostMix: 0.89,
    frostEdge: 1.15,
    dark: {
      tintColor: "#18181b",
      tint: 0.24,
      borderAlpha: 0.28,
      outlineAlpha: 0.14,
    },
  });

  assert.deepEqual(cardGlassOptics(glass), {
    refraction: 1.15,
    saturation: 1.55,
    dispersion: 0.18,
    frostMix: 0.89,
    frostEdge: 1.15,
    dark: {
      tintColor: "#141416",
      tint: 0.34,
      borderAlpha: 0.36,
      outlineAlpha: 0.16,
    },
  });

  assert.equal(buttonClearTint(glass), 0.16);
  assert.equal(buttonClearTint({ ...glass, tint: 1 }), 0.42);
});
