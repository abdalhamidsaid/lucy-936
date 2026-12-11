import type { Board } from './types';

/** Records that a real caller reached the board. Nothing here reasons: it only notes who called and when. */
export function stampAgent(board: Board, role: 'lucy' | 'refresh'): void {
  board.agents = board.agents || {};
  const prev = board.agents[role];
  board.agents[role] = { lastSeenAt: new Date().toISOString(), calls: (prev?.calls || 0) + 1 };
}

