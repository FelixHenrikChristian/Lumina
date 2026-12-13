import type { GlassConfig } from "../core/models";
import type { GlassOptics } from "./liquid-glass";

/** WebGL2 optics for structural panels (sidebar, main workspace) so the wallpaper shines through. */
export function panelGlassOptics(glass: GlassConfig): GlassOptics {
  return {
    refraction: glass.refraction,
    saturation: glass.saturation,
    dispersion: glass.dispersion,
    frostMix: 0.89,
    frostEdge: 1.15,
    dark: {
      tintColor: "#18181b",
      tint: glass.tint,
      borderAlpha: 0.28,
      outlineAlpha: 0.14,
    },
  };
}

/** WebGL2 optics for modal dialogs, aligned with GlassPopup's clear-edge liquid recipe. */
export function cardGlassOptics(glass: GlassConfig): GlassOptics {
  const dialogTint = Math.round(Math.min(Math.max(glass.tint + 0.1, 0.34), 0.78) * 100) / 100;
  return {
    refraction: glass.refraction,
    saturation: glass.saturation,
    dispersion: glass.dispersion,
    frostMix: 0.89,
    frostEdge: 1.15,
    dark: {
      tintColor: "#141416",
      tint: dialogTint,
      borderAlpha: 0.36,
      outlineAlpha: 0.16,
    },
  };
}

/** Clear glass controls stay airy so labels read crisply while bending the surface behind them. */
export function buttonClearTint(glass: GlassConfig): number {
  return Math.round(Math.min(Math.max(glass.tint * 0.65, 0.14), 0.42) * 100) / 100;
}
