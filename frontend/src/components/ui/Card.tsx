import type { ElementType, ReactNode } from "react";

export type CardTone = "default" | "novel" | "warning" | "error";

const toneBorder: Record<CardTone, string> = {
  default: "border-outline",
  novel: "border-lime-highlight/35",
  warning: "border-warning/35",
  error: "border-error/35",
};

interface CardProps {
  as?: ElementType;
  role?: string;
  tone?: CardTone;
  padded?: boolean;
  className?: string;
  children: ReactNode;
}

export function Card({ role, as: Tag = "article", tone = "default", padded = true, className = "", children }: CardProps) {
  return <Tag role={role} data-slot="card" className={`canopy-card @container min-w-0 max-w-full bg-surface-container border ${toneBorder[tone]} rounded-lg ${padded ? "p-gutter-lg sm:p-5" : "overflow-hidden"} ${className}`}>{children}</Tag>;
}

interface CardHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  aside?: ReactNode;
}

export function CardHeader({ title, subtitle, icon, aside }: CardHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-gutter-md">
      <div className="flex min-w-0 flex-col gap-gutter-xs">
        <div className="flex items-center gap-gutter-sm">
          {icon}
          <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
        </div>
        {subtitle && <p className="font-body text-body-sm text-on-surface-variant text-balance">{subtitle}</p>}
      </div>
      {aside}
    </header>
  );
}
