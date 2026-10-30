import { motion } from "framer-motion";

export function GhostMark({ size = 40 }: { size?: number }) {
  return (
    <motion.div
      animate={{ y: [0, -4, 0] }}
      transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
      style={{ width: size, height: size }}
      className="relative shrink-0"
    >
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
        <defs>
          <linearGradient id="ghostBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e9f6ff" />
            <stop offset="100%" stopColor="#9fd8ff" />
          </linearGradient>
        </defs>
        <circle
          cx="32"
          cy="32"
          r="27"
          fill="none"
          stroke="#ff2d55"
          strokeWidth="4"
          opacity="0.95"
        />
        <path
          d="M32 12c-8.3 0-14 6.1-14 14v20c0 1.3 1.6 2 2.6 1l4-3.6c.6-.5 1.5-.5 2.1 0l4 3.6c.6.5 1.5.5 2.1 0l4-3.6c.6-.5 1.5-.5 2.1 0l4 3.6c1 .9 2.6.2 2.6-1V26c0-7.9-5.7-14-14-14Z"
          fill="url(#ghostBody)"
          stroke="#0b0d16"
          strokeWidth="2"
        />
        <circle cx="26" cy="27" r="3" fill="#0b0d16" />
        <circle cx="39" cy="27" r="3" fill="#0b0d16" />
        <path
          d="M32 45 12 25"
          stroke="#ff2d55"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
    </motion.div>
  );
}
