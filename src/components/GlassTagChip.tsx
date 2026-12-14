import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { GlassLayer, type GlassOptics } from "./liquid-glass";

const TAG_GLASS_OPTICS: GlassOptics = {
  shadow: 0.45,
  shadowSoftness: 0.72,
  shadowOffset: 0.58,
  bevel: 0.9,
  rim: 1.05,
};

type CommonProps = {
  color: string;
  label: string;
  trailing?: ReactNode;
  interactive?: boolean;
  className?: string;
};

type ButtonVariantProps = CommonProps & {
  as?: "button";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "color" | "className">;

type SpanVariantProps = CommonProps & {
  as: "span";
  title?: string;
};

export type GlassTagChipProps = ButtonVariantProps | SpanVariantProps;

/**
 * Tinted WebGL2 liquid-glass tag chip. Uses `pull={false}` so HTML5 drag-and-drop
 * stays responsive when dragging tags from the sidebar onto file cards.
 */
export function GlassTagChip(props: GlassTagChipProps) {
  const {
    color,
    label,
    trailing,
    interactive = true,
    className = "",
  } = props;

  const chipStyle = { "--tag-color": color } as CSSProperties;
  const classes = ["glass-tag-chip", className].filter(Boolean).join(" ");

  const content = (
    <>
      <GlassLayer
        material="tinted"
        pull={false}
        swell={interactive}
        optics={TAG_GLASS_OPTICS}
      />
      <span className="glass-tag-chip-inner">
        <span className="tag-chip-dot" aria-hidden="true" />
        <span className="tag-chip-label">{label}</span>
        {trailing}
      </span>
    </>
  );

  if (props.as === "span") {
    return (
      <span
        data-glass-host=""
        className={classes}
        style={chipStyle}
        title={props.title ?? label}
      >
        {content}
      </span>
    );
  }

  const {
    as: _as,
    color: _color,
    label: _label,
    trailing: _trailing,
    interactive: _interactive,
    className: _className,
    type = "button",
    ...buttonProps
  } = props;

  return (
    <button
      {...buttonProps}
      type={type}
      data-glass-host=""
      className={classes}
      style={chipStyle}
    >
      {content}
    </button>
  );
}
