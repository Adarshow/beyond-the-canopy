import type { ReactNode } from "react";

export type BadgeVariant = "known" | "novel" | "warning" | "error" | "neutral" | "outline";

const variants: Record<BadgeVariant, string> = {
  known: "bg-primary/10 text-primary border border-primary/20",
  novel: "bg-lime-highlight/10 text-lime-highlight border border-lime-highlight/20",
  warning: "bg-warning/10 text-warning border border-warning/20",
  error: "bg-error/10 text-error border border-error/20",
  neutral: "bg-surface-container-high text-on-surface",
  outline: "bg-surface-container border border-outline text-on-surface-variant",
};

export function Badge({ variant = "neutral", children }: { variant?: BadgeVariant; children: ReactNode }) {
  return <span className={`font-label text-label-sm px-gutter-sm py-0.5 rounded-full whitespace-nowrap ${variants[variant]}`}>{children}</span>;
}
