import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { dayNumber, utcDateKey } from '../shared/day';
import { GAME_NAMES, GAME_TAGLINES, parsePostMeta } from '../shared/games';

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
  const icon = meta.game === 'onespark' ? '💥' : '📏';
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#2b2140] p-5 text-center text-white">
      <div className="text-5xl">{icon}</div>
      <div>
        <p className="text-xs font-extrabold uppercase tracking-widest text-white/60">
          Day {dayNumber(meta.dateKey)}
          {over ? ' · over' : ''}
        </p>
        <h1 className="text-3xl font-black">{GAME_NAMES[meta.game]}</h1>
        <p className="mt-1 text-sm text-white/80">{GAME_TAGLINES[meta.game]}</p>
      </div>
      <button
        className="btn3d btn-yellow shine min-h-12 px-10 text-lg font-extrabold"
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
