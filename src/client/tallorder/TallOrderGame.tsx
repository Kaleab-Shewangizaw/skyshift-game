import { ResultCard } from '../app/ResultCard';
import type { GameProps } from '../app/types';

// Placeholder until the game lands.
export const TallOrderGame = (props: GameProps) => (
  <div className="flex h-full items-center p-4">
    <ResultCard {...props} headline="Coming soon" />
  </div>
);
