import type { Chaser } from '../../shared/outclimb/daily';
import alienSwarmImg from '../assets/alien-swarm.png?inline';
import pipCaughtImg from '../assets/pip-caught.png?inline';
import pipImg from '../assets/pip.png?inline';

type PortraitProps = {
  className?: string;
  alt?: string;
};

export const PipPortrait = ({ className, alt = 'Pip' }: PortraitProps) => (
  <img
    src={pipImg}
    alt={alt}
    draggable={false}
    className={`select-none object-contain drop-shadow-[0_4px_0_rgba(45,33,64,0.45)] ${className ?? ''}`}
  />
);

export const PipCaughtPortrait = ({
  className,
  alt = 'Pip caught',
}: PortraitProps) => (
  <img
    src={pipCaughtImg}
    alt={alt}
    draggable={false}
    className={`select-none object-contain drop-shadow-[0_4px_0_rgba(45,33,64,0.45)] ${className ?? ''}`}
  />
);

const GloopSvg = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 256 256"
    fill="none"
    className={className}
    aria-label="Gloop"
  >
    <defs>
      <linearGradient
        id="gloop-body"
        x1="128"
        y1="68"
        x2="128"
        y2="232"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#9af55b" />
        <stop offset="55%" stopColor="#5fcf3a" />
        <stop offset="100%" stopColor="#2f9128" />
      </linearGradient>
      <radialGradient id="gloop-eye" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="55%" stopColor="#f6ffb0" />
        <stop offset="100%" stopColor="#d7f24c" />
      </radialGradient>
    </defs>
    {/* Eye stalks */}
    <path
      d="M84 96C80 72 72 60 68 50"
      stroke="#2d2140"
      strokeWidth="18"
      strokeLinecap="round"
    />
    <path
      d="M84 96C80 72 72 60 68 50"
      stroke="#5fcf3a"
      strokeWidth="10"
      strokeLinecap="round"
    />
    <path
      d="M128 84C128 60 128 46 128 36"
      stroke="#2d2140"
      strokeWidth="18"
      strokeLinecap="round"
    />
    <path
      d="M128 84C128 60 128 46 128 36"
      stroke="#5fcf3a"
      strokeWidth="10"
      strokeLinecap="round"
    />
    <path
      d="M172 96C176 72 184 60 188 50"
      stroke="#2d2140"
      strokeWidth="18"
      strokeLinecap="round"
    />
    <path
      d="M172 96C176 72 184 60 188 50"
      stroke="#5fcf3a"
      strokeWidth="10"
      strokeLinecap="round"
    />

    {/* Slime puddle base & wobbly blob body */}
    <path
      d="M38 196C26 196 22 178 34 166C44 156 44 114 76 94C96 81 160 81 180 94C212 114 212 156 222 166C234 178 230 196 218 196C212 196 208 214 196 214C186 214 186 200 172 200C156 200 156 220 138 220C122 220 122 204 106 204C90 204 90 218 74 218C60 218 58 196 38 196Z"
      fill="url(#gloop-body)"
      stroke="#2d2140"
      strokeWidth="9"
      strokeLinejoin="round"
    />
    {/* Warm coral rim tint on bottom edge */}
    <path
      d="M52 184C68 194 188 194 204 184"
      stroke="#246f21"
      strokeWidth="6"
      strokeLinecap="round"
      opacity="0.45"
    />
    {/* Glossy highlights */}
    <ellipse
      cx="82"
      cy="120"
      rx="18"
      ry="10"
      transform="rotate(-24 82 120)"
      fill="#d6ff9e"
      opacity="0.85"
    />
    <circle cx="106" cy="108" r="5" fill="#efffd1" opacity="0.9" />

    {/* Three glowing eyes */}
    <circle
      cx="66"
      cy="48"
      r="20"
      fill="url(#gloop-eye)"
      stroke="#2d2140"
      strokeWidth="7"
    />
    <circle cx="69" cy="49" r="7.5" fill="#2d2140" />
    <circle cx="65" cy="45" r="3" fill="#ffffff" />

    <circle
      cx="128"
      cy="34"
      r="23"
      fill="url(#gloop-eye)"
      stroke="#2d2140"
      strokeWidth="7"
    />
    <circle cx="131" cy="35" r="8.5" fill="#2d2140" />
    <circle cx="126" cy="31" r="3.4" fill="#ffffff" />

    <circle
      cx="190"
      cy="48"
      r="20"
      fill="url(#gloop-eye)"
      stroke="#2d2140"
      strokeWidth="7"
    />
    <circle cx="187" cy="49" r="7.5" fill="#2d2140" />
    <circle cx="184" cy="45" r="3" fill="#ffffff" />

    {/* Mischievous grin */}
    <path
      d="M84 146C106 168 152 168 174 144C178 139 182 146 177 156C164 179 94 180 80 156C76 148 79 142 84 146Z"
      fill="#2d2140"
    />
    <path d="M98 156L104 166L112 158Z" fill="#fff6d6" />
    <path d="M148 158L155 166L161 155Z" fill="#fff6d6" />
  </svg>
);

const BruteSvg = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 256 256"
    fill="none"
    className={className}
    aria-label="Brute"
  >
    <defs>
      <linearGradient
        id="brute-body"
        x1="128"
        y1="54"
        x2="128"
        y2="232"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#9b83ab" />
        <stop offset="50%" stopColor="#6e5a7d" />
        <stop offset="100%" stopColor="#463754" />
      </linearGradient>
      <linearGradient id="brute-horn" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#fff7e2" />
        <stop offset="100%" stopColor="#d9b98c" />
      </linearGradient>
    </defs>
    {/* Hulking shoulders */}
    <path
      d="M34 226C26 178 46 134 80 124H176C210 134 230 178 222 226C220 234 36 234 34 226Z"
      fill="url(#brute-body)"
      stroke="#2d2140"
      strokeWidth="9"
      strokeLinejoin="round"
    />
    {/* Horns */}
    <path
      d="M78 74C54 58 46 34 54 22C66 30 82 44 96 58Z"
      fill="url(#brute-horn)"
      stroke="#2d2140"
      strokeWidth="8"
      strokeLinejoin="round"
    />
    <path
      d="M178 74C202 58 210 34 202 22C190 30 174 44 160 58Z"
      fill="url(#brute-horn)"
      stroke="#2d2140"
      strokeWidth="8"
      strokeLinejoin="round"
    />
    {/* Rocky head */}
    <path
      d="M74 86C74 58 98 46 128 46C158 46 182 58 182 86L188 134C188 156 162 170 128 170C94 170 68 156 68 134Z"
      fill="url(#brute-body)"
      stroke="#2d2140"
      strokeWidth="9"
      strokeLinejoin="round"
    />
    {/* Simple stone cracks & highlight */}
    <path
      d="M128 48L122 66L132 76"
      stroke="#2d2140"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity="0.7"
    />
    <path
      d="M84 188L108 176"
      stroke="#9b83ab"
      strokeWidth="6"
      strokeLinecap="round"
      opacity="0.55"
    />
    {/* Heavy brow & glowing orange eyes */}
    <path
      d="M84 96L116 108"
      stroke="#2d2140"
      strokeWidth="9"
      strokeLinecap="round"
    />
    <path
      d="M172 96L140 108"
      stroke="#2d2140"
      strokeWidth="9"
      strokeLinecap="round"
    />
    <ellipse
      cx="102"
      cy="112"
      rx="13"
      ry="10"
      fill="#ff9a2b"
      stroke="#2d2140"
      strokeWidth="5"
    />
    <ellipse
      cx="154"
      cy="112"
      rx="13"
      ry="10"
      fill="#ff9a2b"
      stroke="#2d2140"
      strokeWidth="5"
    />
    <circle cx="102" cy="112" r="4" fill="#fff5b8" />
    <circle cx="154" cy="112" r="4" fill="#fff5b8" />
    {/* Menacing scowl with underbite tusks */}
    <path
      d="M96 144C112 136 144 136 160 144"
      stroke="#2d2140"
      strokeWidth="8"
      strokeLinecap="round"
    />
    <path
      d="M100 142L106 128L113 140Z"
      fill="#fff4dc"
      stroke="#2d2140"
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <path
      d="M156 142L150 128L143 140Z"
      fill="#fff4dc"
      stroke="#2d2140"
      strokeWidth="4"
      strokeLinejoin="round"
    />
  </svg>
);

const StalkerSvg = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 256 256"
    fill="none"
    className={className}
    aria-label="Stalker"
  >
    <defs>
      <linearGradient
        id="stalker-body"
        x1="128"
        y1="24"
        x2="128"
        y2="236"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#2f2445" />
        <stop offset="50%" stopColor="#1b1429" />
        <stop offset="100%" stopColor="#100b1a" />
      </linearGradient>
      <radialGradient id="stalker-eye" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#f2ff9e" />
        <stop offset="60%" stopColor="#c8ff3c" />
        <stop offset="100%" stopColor="#7cd91e" />
      </radialGradient>
    </defs>
    {/* Spindly shadowy fingers reaching up on both sides */}
    <path
      d="M62 224C48 186 44 156 54 128M44 148L32 122M54 138L48 108M66 142L68 114"
      stroke="#2d2140"
      strokeWidth="14"
      strokeLinecap="round"
    />
    <path
      d="M62 224C48 186 44 156 54 128M44 148L32 122M54 138L48 108M66 142L68 114"
      stroke="#181226"
      strokeWidth="7"
      strokeLinecap="round"
    />
    <path
      d="M194 224C208 186 212 156 202 128M212 148L224 122M202 138L208 108M190 142L188 114"
      stroke="#2d2140"
      strokeWidth="14"
      strokeLinecap="round"
    />
    <path
      d="M194 224C208 186 212 156 202 128M212 148L224 122M202 138L208 108M190 142L188 114"
      stroke="#181226"
      strokeWidth="7"
      strokeLinecap="round"
    />

    {/* Tall slender shadow body */}
    <path
      d="M84 232C82 178 86 132 82 94C78 54 98 26 128 26C158 26 178 54 174 94C170 132 174 178 172 232Z"
      fill="url(#stalker-body)"
      stroke="#4b3a6e"
      strokeWidth="6"
      strokeLinejoin="round"
    />
    {/* Subtle violet rim highlight */}
    <path
      d="M96 66C100 46 116 38 134 38"
      stroke="#7b63ab"
      strokeWidth="5"
      strokeLinecap="round"
      opacity="0.55"
    />
    {/* Outer lime glow */}
    <circle cx="128" cy="96" r="44" fill="#c8ff3c" opacity="0.22" />
    {/* Single huge glowing lime eye */}
    <circle
      cx="128"
      cy="96"
      r="32"
      fill="url(#stalker-eye)"
      stroke="#2d2140"
      strokeWidth="7"
    />
    {/* Vertical slit pupil */}
    <ellipse cx="128" cy="96" rx="8" ry="20" fill="#100b1a" />
    <circle cx="118" cy="84" r="5" fill="#ffffff" opacity="0.9" />
  </svg>
);

export const AlienPortrait = ({
  kind,
  className,
}: {
  kind: Chaser;
  className?: string;
}) => {
  if (kind === 'swarm')
    return (
      <img
        src={alienSwarmImg}
        alt="The Swarm"
        draggable={false}
        className={`select-none object-contain drop-shadow-[0_3px_0_rgba(45,33,64,0.45)] ${className ?? ''}`}
      />
    );
  if (kind === 'gloop')
    return <GloopSvg {...(className !== undefined ? { className } : {})} />;
  if (kind === 'brute')
    return <BruteSvg {...(className !== undefined ? { className } : {})} />;
  return <StalkerSvg {...(className !== undefined ? { className } : {})} />;
};
