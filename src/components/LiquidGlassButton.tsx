import {
  forwardRef,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import { GlassButton } from "./liquid-glass";
import { useLumina } from "../state/store";
import { buttonClearTint } from "./glassOptics";

export type LiquidGlassButtonVariant = "default" | "primary" | "danger";
export type LiquidGlassButtonSize = "regular" | "compact";

export interface LiquidGlassButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  children: ReactNode;
  variant?: LiquidGlassButtonVariant;
  size?: LiquidGlassButtonSize;
}

const VARIANT_CLASSES: Record<LiquidGlassButtonVariant, string> = {
  default: "text-white/90",
  primary: "bg-[#2f81f7]/88 text-white",
  danger: "bg-[#d94862]/82 text-white",
};

const SIZE_CLASSES: Record<LiquidGlassButtonSize, string> = {
  regular: "!h-8 !px-4 !text-[13px]",
  compact: "!h-7 !px-3 !text-xs !font-medium",
};

export const LiquidGlassButton = forwardRef<
  HTMLButtonElement,
  LiquidGlassButtonProps
>(function LiquidGlassButton(
  {
    children,
    className = "",
    disabled = false,
    onClick,
    size = "regular",
    type = "button",
    variant = "default",
    ...buttonProps
  },
  ref,
) {
  const glass = useLumina((state) => state.settings.glass);
  const material = variant === "default" ? "clear" : "tinted";
  const classes = [
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <GlassButton
      {...buttonProps}
      ref={ref}
      type={type}
      disabled={disabled}
      size="sm"
      material={material}
      tint={material === "clear" ? buttonClearTint(glass) : undefined}
      pull={disabled ? false : glass.pull}
      tempo={glass.tempo}
      className={classes}
      onClick={
        onClick
          ? (event) => onClick(event as unknown as MouseEvent<HTMLButtonElement>)
          : undefined
      }
    >
      {children}
    </GlassButton>
  );
});

LiquidGlassButton.displayName = "LiquidGlassButton";
