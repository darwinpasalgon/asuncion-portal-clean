export default function FeatureIcon({ name, size = 19 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" focusable="false">
      <use href={`/feature-icons.svg#${name}`} />
    </svg>
  );
}
