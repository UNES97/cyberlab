/**
 * CYBERLAB brand — "the network in the flask".
 * A lab flask whose liquid holds a tiny network: experimenting on systems,
 * safely contained. Flat: near-black outline, one blue, white details.
 */
export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      {/* liquid */}
      <path d="M11.4 22.5h17.2l4.1 7.6a4 4 0 0 1-3.5 5.9H10.8a4 4 0 0 1-3.5-5.9l4.1-7.6Z" fill="#7c3aed" />
      {/* network inside the liquid */}
      <path d="m13.8 30.6 6.2-3.6 6.3 3.9" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="13.8" cy="30.6" r="2.1" fill="#fff" />
      <circle cx="20" cy="27" r="2.1" fill="#fff" />
      <circle cx="26.3" cy="30.9" r="2.1" fill="#fff" />
      {/* rising bubbles */}
      <circle cx="21.6" cy="18" r="1.6" fill="#7c3aed" />
      <circle cx="18.6" cy="13.4" r="1.05" fill="#7c3aed" />
      {/* flask outline */}
      <path
        d="M16.3 4.5v9.9L6.4 31a4.6 4.6 0 0 0 4 6.9h19.2a4.6 4.6 0 0 0 4-6.9l-9.9-16.6V4.5"
        stroke="#18181b"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path d="M13.8 4.5h12.4" stroke="#18181b" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-baseline gap-1.5 text-[19px] leading-none" aria-label="cyberlab">
      <span className="font-bold text-signal" aria-hidden>
        &gt;_
      </span>
      <span className="font-bold tracking-[-0.035em] text-fg">cyberlab</span>
    </span>
  );
}
