import { useNavigate } from "react-router-dom";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <Card className="flex flex-col items-center justify-center gap-gutter-md min-h-[320px] text-center">
      <span className="font-mono text-mono-md text-on-surface-variant">404</span>
      <h1 className="font-headline text-headline-lg text-on-surface">Page not found</h1>
      <Button variant="primary" icon="grid_view" onClick={() => navigate("/")}>
        Back to overview
      </Button>
    </Card>
  );
}
