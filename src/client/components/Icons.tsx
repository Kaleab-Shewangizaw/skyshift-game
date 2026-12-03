import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const NAVY = '#2d2140';

export const StarIcon = ({ size = 20, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <defs>
      <linearGradient
        id="oc-star"
        x1="32"
        y1="6"
        x2="32"
        y2="58"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#ffe875" />
        <stop offset="55%" stopColor="#ffc23d" />
        <stop offset="100%" stopColor="#ff8a3d" />
      </linearGradient>
    </defs>
    <path
      d="M32 6.5L39.6 21.8L56.5 24.3L44.2 36.2L47.1 53.1L32 45.1L16.9 53.1L19.8 36.2L7.5 24.3L24.4 21.8L32 6.5Z"
      fill="url(#oc-star)"
      stroke={NAVY}
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    <path
      d="M27.5 23.5L32 14.5L35 20.8"
      stroke="#fff9d6"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.9"
    />
  </svg>
);

export const StarEmptyIcon = ({ size = 20, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <path
      d="M32 7.5L39.2 22.1L55.3 24.5L43.6 35.8L46.4 51.9L32 44.3L17.6 51.9L20.4 35.8L8.7 24.5L24.8 22.1L32 7.5Z"
      fill="#483b66"
      fillOpacity="0.35"
      stroke="#7b6d99"
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
  </svg>
);

/** Two bars: pause. */
export const PauseIcon = ({ size = 22, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    {[16, 37].map((x) => (
      <rect
        key={x}
        x={x}
        y={13}
        width={11}
        height={38}
        rx={4}
        fill="#fff4dc"
        stroke={NAVY}
        strokeWidth="4.2"
      />
    ))}
  </svg>
);

export const SoundOnIcon = ({ size = 22, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <path
      d="M14 25H23L35 15V49L23 39H14C11.8 39 10 37.2 10 35V29C10 26.8 11.8 25 14 25Z"
      fill="#fff4dc"
      stroke={NAVY}
      strokeWidth="4.2"
      strokeLinejoin="round"
    />
    <path
      d="M42 24.5C44.8 27.3 44.8 36.7 42 39.5"
      stroke="#7cf7ff"
      strokeWidth="4.5"
      strokeLinecap="round"
    />
    <path
      d="M49 18C54.5 23.8 54.5 40.2 49 46"
      stroke="#ffc23d"
      strokeWidth="4.5"
      strokeLinecap="round"
    />
  </svg>
);

export const SoundOffIcon = ({ size = 22, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <path
      d="M14 25H23L35 15V49L23 39H14C11.8 39 10 37.2 10 35V29C10 26.8 11.8 25 14 25Z"
      fill="#cfc6dc"
      stroke={NAVY}
      strokeWidth="4.2"
      strokeLinejoin="round"
    />
    <path
      d="M43 24L55 40M55 24L43 40"
      stroke="#ff6b6b"
      strokeWidth="5"
      strokeLinecap="round"
    />
  </svg>
);

export const SpeedIcon = ({ size = 18, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <defs>
      <linearGradient
        id="oc-bolt"
        x1="32"
        y1="6"
        x2="32"
        y2="58"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#fff394" />
        <stop offset="50%" stopColor="#ffc23d" />
        <stop offset="100%" stopColor="#ff7a3d" />
      </linearGradient>
    </defs>
    <path
      d="M36 6L14 35H30L26 58L50 28H34L36 6Z"
      fill="url(#oc-bolt)"
      stroke={NAVY}
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
  </svg>
);

export const CrownIcon = ({ size = 20, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <defs>
      <linearGradient
        id="oc-crown"
        x1="32"
        y1="12"
        x2="32"
        y2="52"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#fff199" />
        <stop offset="60%" stopColor="#ffc23d" />
        <stop offset="100%" stopColor="#ff8a3d" />
      </linearGradient>
    </defs>
    <path
      d="M10 46L7 20L22 31L32 14L42 31L57 20L54 46C54 48.2 52.2 50 50 50H14C11.8 50 10 48.2 10 46Z"
      fill="url(#oc-crown)"
      stroke={NAVY}
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    <circle
      cx="32"
      cy="12"
      r="4"
      fill="#ff6fae"
      stroke={NAVY}
      strokeWidth="3"
    />
    <circle
      cx="7"
      cy="18"
      r="3.5"
      fill="#7cf7ff"
      stroke={NAVY}
      strokeWidth="3"
    />
    <circle
      cx="57"
      cy="18"
      r="3.5"
      fill="#7cf7ff"
      stroke={NAVY}
      strokeWidth="3"
    />
  </svg>
);

export const StreakIcon = ({ size = 18, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <defs>
      <linearGradient
        id="oc-flame"
        x1="32"
        y1="6"
        x2="32"
        y2="56"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#ffe46b" />
        <stop offset="50%" stopColor="#ff8a3d" />
        <stop offset="100%" stopColor="#ff4d5a" />
      </linearGradient>
    </defs>
    <path
      d="M34 6C34 6 48 18 48 34C48 45.5 40.8 55 32 55C23.2 55 16 46.5 16 35C16 26 22 19 22 19C22 19 23.5 26 27 26C25 18 34 6 34 6Z"
      fill="url(#oc-flame)"
      stroke={NAVY}
      strokeWidth="4.2"
      strokeLinejoin="round"
    />
    <path d="M32 33C36 37 37 44 32 48C27 44 28 37 32 33Z" fill="#fff5b8" />
  </svg>
);

export const HeightIcon = ({ size = 20, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <rect
      x="10"
      y="38"
      width="22"
      height="14"
      rx="4"
      fill="#ff9f43"
      stroke={NAVY}
      strokeWidth="3.8"
    />
    <rect
      x="12"
      y="25"
      width="20"
      height="13"
      rx="4"
      fill="#4ea8f5"
      stroke={NAVY}
      strokeWidth="3.8"
    />
    <rect
      x="10"
      y="12"
      width="22"
      height="13"
      rx="4"
      fill="#4fc27a"
      stroke={NAVY}
      strokeWidth="3.8"
    />
    <path
      d="M46 50V14M46 14L38 23M46 14L54 23"
      stroke="#ffc23d"
      strokeWidth="5.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const CheckIcon = ({ size = 20, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <circle
      cx="32"
      cy="32"
      r="24"
      fill="#2a9d8f"
      stroke={NAVY}
      strokeWidth="4.5"
    />
    <path
      d="M21 33L29 41L44 24"
      stroke="#fff8ea"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ShareIcon = ({ size = 20, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <path
      d="M14 14H50C53.3 14 56 16.7 56 20V40C56 43.3 53.3 46 50 46H28L16 55V46H14C10.7 46 8 43.3 8 40V20C8 16.7 10.7 14 14 14Z"
      fill="#7cf7ff"
      stroke={NAVY}
      strokeWidth="4.2"
      strokeLinejoin="round"
    />
    <path
      d="M32 38V22M32 22L24 30M32 22L40 30"
      stroke={NAVY}
      strokeWidth="4.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** A life. */
export const HeartIcon = ({ size = 20, className, ...rest }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    {...rest}
  >
    <defs>
      <linearGradient
        id="oc-heart"
        x1="32"
        y1="10"
        x2="32"
        y2="56"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#ff9ec7" />
        <stop offset="60%" stopColor="#ff4f8b" />
        <stop offset="100%" stopColor="#e0306e" />
      </linearGradient>
    </defs>
    <path
      d="M32 55C32 55 7 40.5 7 23.5C7 15.5 13 9.5 20.5 9.5C25.6 9.5 29.6 12.4 32 16.6C34.4 12.4 38.4 9.5 43.5 9.5C51 9.5 57 15.5 57 23.5C57 40.5 32 55 32 55Z"
      fill="url(#oc-heart)"
      stroke={NAVY}
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    <path
      d="M15 22C15 18 18 15.5 21.5 15.5"
      stroke="#ffe3ef"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
  </svg>
);
