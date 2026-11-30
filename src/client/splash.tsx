import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { dayNumber, utcDateKey } from '../shared/day';
import { GAME_NAMES, GAME_TAGLINES, parsePostMeta } from '../shared/games';
import splashUrl from './assets/splash.jpg?inline';
import logoUrl from './assets/logo.png?inline';

// Inline (feed) view: keep it light. The games load in game.html.
export const Splash = () => {
  const meta = parsePostMeta(context.postData);
  if (!meta)
    return (
      <div className="flex h-full items-center justify-center bg-[#2b2140] p-5 text-center font-bold text-white">
        This post is not a daily game post.
      </div>
    );
  const over = meta.dateKey !== utcDateKey();
  return (
    <div
      className="relative flex h-full flex-col items-center justify-end gap-2 overflow-hidden bg-[#7a6ee0] bg-cover bg-center p-4 pb-5 text-center text-white"
      style={{ backgroundImage: `url(${splashUrl})` }}
    >
      {/* The key art is the cover; darken only the bottom so the text reads. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-[#2b2140]/85" />
      <img
        src={logoUrl}
        alt={GAME_NAMES[meta.game]}
        draggable={false}
        className="relative w-56 max-w-[70%] select-none drop-shadow-[0_4px_0_rgba(45,33,64,0.6)]"
        style={{
          aspectRatio: '1024 / 330',
          objectFit: 'cover',
          objectPosition: 'top',
        }}
      />
      <div className="relative">
        <p className="text-outline-sm text-xs font-extrabold uppercase tracking-widest">
          Day {dayNumber(meta.dateKey)}
          {over ? ' · over' : ''}
        </p>
        <p className="text-outline-sm mt-0.5 text-sm font-bold">
          {GAME_TAGLINES[meta.game]}
        </p>
      </div>
      <button
        className="btn3d btn-yellow shine relative min-h-12 px-10 text-lg font-extrabold"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        {over ? 'See results' : 'Play'}
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
