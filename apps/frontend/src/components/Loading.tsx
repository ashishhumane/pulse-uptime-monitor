export function Loading({ label = "Loading workspace" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="skeleton">
      <span className="sr-only">{label}</span>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
