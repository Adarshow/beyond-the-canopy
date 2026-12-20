import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon } from "./Icon";

export type ButtonVariant = "primary" | "secondary" | "link";

const variants: Record<ButtonVariant, string> = {
  primary: "px-gutter-lg py-gutter-sm rounded bg-primary text-on-primary hover:opacity-90 transition-opacity duration-state-change",
  secondary: "px-gutter-lg py-gutter-sm rounded bg-surface-container border border-outline text-on-surface hover:bg-surface-container-high transition-colors duration-state-change",
  link: "text-primary hover:underline",
};

const iconTone: Record<ButtonVariant, string> = {
  primary: "",
  secondary: "text-on-surface-variant",
  link: "",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: string;
  trailingIcon?: string;
  children: ReactNode;
}

export function Button({ variant = "secondary", icon, trailingIcon, className = "", children, type = "button", ...rest }: ButtonProps) {
  const text = variant === "link" ? "text-label-md" : "text-label-lg";
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-gutter-sm font-label disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} className={`text-headline-sm ${iconTone[variant]}`} />}
      <span className={text}>{children}</span>
      {trailingIcon && <Icon name={trailingIcon} className="text-headline-sm" />}
    </button>
  );
}
