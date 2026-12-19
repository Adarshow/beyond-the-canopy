import type { ReactNode } from "react";
import { Badge } from "./Badge";

interface PageHeaderProps {
  title: string;
  description: string;
  badge?: ReactNode;
  actions?: ReactNode;
  /** Breakpoint at which title and actions sit side by side; pages with many actions wait until xl. */
  inlineFrom?: "lg" | "xl";
}

export function PageHeader({ title, description, badge = <Badge variant="outline">Demo Data · Illustrative</Badge>, actions, inlineFrom = "lg" }: PageHeaderProps) {
  const layout = inlineFrom === "xl" ? "xl:flex-row xl:items-end" : "lg:flex-row lg:items-end";
  return (
    <section className={`flex flex-col ${layout} justify-between gap-gutter-lg`}>
      <div className="flex flex-col gap-gutter-xs max-w-2xl">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <h1 className="font-headline text-headline-lg text-on-surface text-balance">{title}</h1>
          {badge}
        </div>
        <p className="font-body text-body-lg text-on-surface-variant text-pretty">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-gutter-md">{actions}</div>}
    </section>
  );
}
