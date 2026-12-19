import { Card } from "../components/ui/Card";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import type { ScreenRoute } from "../routes";

export function PlaceholderPage({ route }: { route: ScreenRoute }) {
  return (
    <>
      <PageHeader title={route.title} description="This screen is being ported from the Stitch design." />
      <Card className="flex flex-col items-center justify-center gap-gutter-md min-h-[320px] text-center">
        <Icon name={route.icon} className="text-display-lg text-primary" />
        <p className="font-body text-body-md text-on-surface-variant">Coming in a later implementation step.</p>
      </Card>
    </>
  );
}
