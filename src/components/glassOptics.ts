import type { GlassConfig } from "../core/models";
import type { GlassOptics } from "./liquid-glass";

/** Official GlassCard optics with user-editable GlassConfig applied. */
export function panelGlassOptics(glass: GlassConfig): GlassOptics {
  return {
    refraction: glass.refraction,
    saturation: glass.saturation,
    dispersion: glass.dispersion,
    dark: {
      tint: glass.tint,
    },
  };
}

/** Official GlassDialog optics with user refraction, saturation, and dispersion applied. */
export function dialogGlassOptics(glass: GlassConfig): GlassOptics {
  return {
    refraction: glass.refraction,
    saturation: glass.saturation,
    dispersion: glass.dispersion,
  };
}

/** Luminous Apple titanium-glass active pill for GlassTabs / GlassLens in dark mode (avoids overly black neutral-700). */
export const GLASS_TAB_HIGHLIGHT =
  "bg-[#5a5e68] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_8px_rgba(0,0,0,0.24)]";
