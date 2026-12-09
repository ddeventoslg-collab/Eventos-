import { Link } from "react-router-dom";
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link className="brand" to="/" aria-label="EventFlow QR, inicio">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 36 36" fill="none">
          <path
            d="M6 14V9a3 3 0 0 1 3-3h5M22 6h5a3 3 0 0 1 3 3v5M30 22v5a3 3 0 0 1-3 3h-5M14 30H9a3 3 0 0 1-3-3v-5"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M11 19h6l3-5 5 8"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {!compact && (
        <span className="brand-name">
          eventflow<span>qr</span>
        </span>
      )}
    </Link>
  );
}
