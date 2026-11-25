import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { utcDateKey } from '../shared/challenge';
import { dailyConfig, dayIndex, headline } from '../shared/daily';

// Inline (feed) view: keep it light. The full game loads in game.html.
// (Phase 5 turns this into the quake warning card.)
export const Splash = () => {
  const dateKey = utcDateKey();
  const day = dailyConfig(dateKey);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#e7f6ff] p-5 text-center">
      <div>
        <p className="text-xs font-extrabold uppercase tracking-widest text-stone-600">
          Skyshift · Day {dayIndex(dateKey)} · today&apos;s quake
        </p>
        <h1 className="text-2xl font-black text-stone-800">{headline(day)}</h1>
        <p className="text-sm text-stone-700">
          Build a tower on a {day.lot.w}×{day.lot.d} lot with ${day.budget}. One
          official quake test. How many floors will stand?
        </p>
      </div>
      <button
        className="min-h-12 rounded-2xl bg-amber-400 px-8 text-lg font-extrabold text-stone-900 shadow-[0_4px_0_#b7791f] transition active:scale-95"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        Build
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
