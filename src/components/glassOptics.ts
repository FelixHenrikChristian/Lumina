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
