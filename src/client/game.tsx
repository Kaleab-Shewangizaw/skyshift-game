import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Placeholder while the two bake-off games are built.
export const Game = () => (
  <div className="flex h-full items-center justify-center bg-[#2b2140] p-6 text-center text-white">
    <p className="text-lg font-bold">New daily games are on the way.</p>
  </div>
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game />
  </StrictMode>
);
