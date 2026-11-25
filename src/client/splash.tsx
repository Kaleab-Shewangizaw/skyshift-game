import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => (
  <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#2b2140] p-5 text-center text-white">
    <p className="text-lg font-bold">New daily games are on the way.</p>
    <button
      className="btn3d btn-yellow min-h-12 px-8 text-lg font-extrabold"
      onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
    >
      Open
    </button>
  </div>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
