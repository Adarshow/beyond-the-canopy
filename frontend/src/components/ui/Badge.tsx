import type { ReactNode } from "react";

export type BadgeVariant = "known" | "novel" | "warning" | "error" | "neutral" | "outline";

const variants: Record<BadgeVariant, string> = {
  known: "bg-primary-container text-on-primary-container",
  novel: "bg-lime-highlight text-on-lime-highlight",
  warning: "bg-warning text-on-warning",
  error: "bg-error text-on-error",
  neutral: "bg-surface-container-high text-on-surface",
  outline: "bg-surface-container border border-outline text-on-surface-variant",
};

export function Badge({ variant = "neutral", children }: { variant?: BadgeVariant; children: ReactNode }) {
  return <span className={`font-label text-label-sm px-gutter-sm py-0.5 rounded-full whitespace-nowrap ${variants[variant]}`}>{children}</span>;
}
