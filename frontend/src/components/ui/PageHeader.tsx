import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description: string;
  badge?: ReactNode;
  actions?: ReactNode;
  /** Breakpoint at which title and actions sit side by side; pages with many actions wait until xl. */
  inlineFrom?: "lg" | "xl";
}

export function PageHeader({ title, description, badge, actions, inlineFrom = "lg" }: PageHeaderProps) {
  const layout = inlineFrom === "xl" ? "@[72rem]:flex-row @[72rem]:items-end" : "@[56rem]:flex-row @[56rem]:items-end";
  return (
    <section className={`flex min-w-0 flex-col ${layout} justify-between gap-gutter-lg`}>
      <div className="flex min-w-0 flex-1 flex-col gap-gutter-sm max-w-2xl">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <h1 className="font-headline text-display-lg-mobile lg:text-display-lg text-on-surface text-balance">{title}</h1>
          {badge}
        </div>
        <p className="font-body text-body-lg text-on-surface-variant text-pretty">{description}</p>
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-gutter-sm">{actions}</div>}
    </section>
  );
}
