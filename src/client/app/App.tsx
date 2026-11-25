import { navigateTo, showLoginPrompt } from '@devvit/web/client';
import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { StateResponse } from '../../shared/api';
import { GAME_NAMES } from '../../shared/games';
import {
  createLocalService,
  createServerService,
  type Service,
} from './service';

// Replaced at build time: normal builds drop the local service and dev bar.
const LOCAL = import.meta.env.VITE_LOCAL_DEMO === '1';

// Each game (and its three.js scene) loads only when its post opens.
const OneSparkGame = lazy(() =>
  import('../onespark/OneSparkGame').then((m) => ({ default: m.OneSparkGame }))
);
const TallOrderGame = lazy(() =>
  import('../tallorder/TallOrderGame').then((m) => ({
    default: m.TallOrderGame,
  }))
);

const Center = ({ children }: { children: ReactNode }) => (
  <div className="flex h-full items-center justify-center p-6 text-center text-lg font-bold text-white">
    {children}
  </div>
);

const openUrl = (url: string) => {
  // Local play mode runs outside Reddit, where navigateTo isn't available.
  if (LOCAL) globalThis.location.search = url;
  else navigateTo(url);
};

export const App = () => {
  const local = useMemo(() => (LOCAL ? createLocalService() : null), []);
  const service: Service = useMemo(
    () => local ?? createServerService(),
    [local]
  );
  const [state, setState] = useState<StateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    service
      .state()
      .then(setState)
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : 'Could not load.')
      );
  }, [service]);

  if (error) return <Center>{error}</Center>;
  if (!state) return <Center>Loading…</Center>;

  const props = { state, service, onState: setState, openUrl };
  return (
    <div className="relative h-full">
      {state.username === null && state.isToday && (
        <button
          className="chip absolute left-1/2 top-2 z-20 -translate-x-1/2 px-3 py-1 text-xs font-bold"
          onClick={() => showLoginPrompt()}
        >
          Log in to play the official round
        </button>
      )}
      <Suspense fallback={<Center>Loading {GAME_NAMES[state.game]}…</Center>}>
        {state.game === 'onespark' ? (
          <OneSparkGame {...props} />
        ) : (
          <TallOrderGame {...props} />
        )}
      </Suspense>
      {local && (
        <div className="absolute bottom-1 left-1 z-30 flex gap-1 text-[10px]">
          <a className="chip px-2 py-0.5" href="?game=onespark">
            One Spark
          </a>
          <a className="chip px-2 py-0.5" href="?game=tallorder">
            Tall Order
          </a>
          <button
            className="chip px-2 py-0.5"
            onClick={() => {
              local.reset();
              globalThis.location.reload();
            }}
          >
            reset today
          </button>
        </div>
      )}
    </div>
  );
};
