import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_GLASS_CONFIG,
  normalizeGlassConfig,
  type GlassConfig,
} from "../src/core/models.ts";
import {
  dialogGlassOptics,
  panelGlassOptics,
} from "../src/components/glassOptics.ts";

test("DEFAULT_GLASS_CONFIG matches official bilalgursen/liquid-glass GlassCard defaults", () => {
  assert.deepEqual(DEFAULT_GLASS_CONFIG, {
    tint: 0.62,
    blur: 3,
    refraction: 1,
    saturation: 1.5,
    dispersion: 0,
    cornerRadius: 28,
    pull: true,
    tempo: "default",
  });
});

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

test("panelGlassOptics and dialogGlassOptics map GlassConfig cleanly for WebGL2 surfaces", () => {
  const glass: GlassConfig = {
    tint: 0.45,
    blur: 6,
    refraction: 1.25,
    saturation: 1.6,
    dispersion: 0.12,
    cornerRadius: 28,
    pull: true,
    tempo: "default",
  };

  assert.deepEqual(panelGlassOptics(glass), {
    refraction: 1.25,
    saturation: 1.6,
    dispersion: 0.12,
    dark: {
      tint: 0.45,
    },
  });

  assert.deepEqual(dialogGlassOptics(glass), {
    refraction: 1.25,
    saturation: 1.6,
    dispersion: 0.12,
  });
});
