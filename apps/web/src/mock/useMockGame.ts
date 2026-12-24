import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { GameView, PlayerCommand } from '../model.ts';
import { sceneImage } from '../scenes.ts';
import { MOCK_BATTLE, isMockBattle, mockCommand } from './battle.ts';
import { MOCK_JOURNAL, MOCK_PARTY, MOCK_SCENE } from './script.ts';
import { MockTable, type MockSnapshot } from './table.ts';

const EMPTY: MockSnapshot = {
  events: [],
  gmBusy: false,
  draft: '',
  error: null,
  liveCheck: null,
  party: MOCK_PARTY,
  suggestions: [],
  round: null,
};

const noSubscription = () => () => {};
const emptySnapshot = () => EMPTY;

/** The demo table as a GameView, so the screens cannot tell it from the live server. */
export function useMockGame(name: string): GameView {
  const [table, setTable] = useState<MockTable | null>(null);

  useEffect(() => {
    const created = new MockTable(name);
    setTable(created);
    return () => created.dispose();
  }, [name]);

  const [combat, setCombat] = useState(() => (isMockBattle() ? MOCK_BATTLE : null));

  const snapshot = useSyncExternalStore(
    table ? table.subscribe : noSubscription,
    table ? table.getSnapshot : emptySnapshot,
  );

  const commands = useMemo(
    () => ({
      dismissCheck: () => table?.dismissCheck(),
      act: (text: string) => table?.act(text) ?? false,
      retract: () => table?.retract(),
      proceed: () => table?.proceed(),
      roll: (expression: string, reason?: string) => table?.roll(expression, reason),
    }),
    [table],
  );

  return {
    ...snapshot,
    ...commands,
    status: 'open',
    everConnected: true,
    mock: true,
    notice: null,
    combat,
    ...(combat ? { command: (command: PlayerCommand) => setCombat((fight) => fight && mockCommand(fight, command)) } : {}),
    partyName: null,
    scenarioId: null,
    scene: MOCK_SCENE,
    sceneImage: sceneImage('watermill'),
    journal: MOCK_JOURNAL,
    time: { day: 2, hour: 18, minute: 30, part: 'evening', longRestIn: 330 },
  };
}
