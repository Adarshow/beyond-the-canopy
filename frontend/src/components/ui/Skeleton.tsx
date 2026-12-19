export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`rounded-md bg-surface-container border border-outline animate-pulse ${className}`} aria-hidden="true" />;
}
