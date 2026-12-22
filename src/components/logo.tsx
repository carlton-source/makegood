/** The bonus brick with a plus pressed into it: your brick back, and more. Same drawing as app/icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 4 32 24" aria-hidden className={className}>
      <path d="M1 10l5-5h25l-5 5z" fill="#ffeaa3"/>
      <path d="M26 10l5-5v17l-5 5z" fill="#b87a08"/>
      <path d="M1 10h25v17h-25z" fill="#ffc93c"/>
      <path d="M1 25h25v2h-25z" fill="#eda21a"/>
      <path d="M11.75 13.5h3.5v4h4V21h-4v4h-3.5v-4h-4v-3.5h4z" fill="#ffeaa3"/>
      <path d="M11.75 12.5h3.5v4h4V20h-4v4h-3.5v-4h-4v-3.5h4z" fill="#1c1a3b"/>
    </svg>
  );
}
