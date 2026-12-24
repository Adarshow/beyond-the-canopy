import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon } from "./Icon";
import { ShadcnButton } from "./shadcn-button";

export type ButtonVariant = "primary" | "secondary" | "link";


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
    <ShadcnButton
      variant={variant === "primary" ? "default" : variant === "secondary" ? "outline" : "link"}
      type={type}
      className={className}
      {...rest}
    >
      {icon && <Icon name={icon} className={`text-headline-sm ${iconTone[variant]}`} />}
      <span className={text}>{children}</span>
      {trailingIcon && <Icon name={trailingIcon} className="text-headline-sm" />}
    </ShadcnButton>
  );
}
