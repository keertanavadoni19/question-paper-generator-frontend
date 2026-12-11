import { CloudOff, RotateCcw } from "lucide-react";
import EmptyState from "./EmptyState";
import Button from "./Button";

// Shown instead of an endless spinner when a page's data could not be loaded.
export default function LoadError({ what = "this page", message, onRetry }) {
  return (
    <div role="alert">
      <EmptyState
        icon={CloudOff}
        title={`Couldn't load ${what}`}
        message={message}
        action={onRetry && <Button size="sm" variant="secondary" icon={RotateCcw} onClick={onRetry}>Try again</Button>}
      />
    </div>
  );
}
