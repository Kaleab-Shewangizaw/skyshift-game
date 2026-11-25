import type { StateResponse } from '../../shared/api';
import type { Service } from './service';

export type GameProps = {
  state: StateResponse;
  service: Service;
  onState: (state: StateResponse) => void;
  /** Open another post (today's, from an old one). */
  openUrl: (url: string) => void;
};
