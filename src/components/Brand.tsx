export function Brand({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 72 68"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M44 9a27 27 0 1 0 0 50" stroke="var(--color-accent)" strokeWidth="8" />
      <path d="m27 51 21-33 20 33M34 40h27" stroke="var(--mark)" strokeWidth="6" />
    </svg>
  )
}
