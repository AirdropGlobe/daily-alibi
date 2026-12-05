import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';

export const Splash = () => {
  const [data, setData] = useState<InitResponse | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) return;
        const json = (await res.json()) as InitResponse;
        if (json.type === 'init') setData(json);
      } catch {
        // splash still works without live data
      }
    };
    void load();
  }, []);

  const dailyCase = data?.dailyCase;
  const player = data?.player;
  const stats = data?.stats;
  const finished = player && player.status !== 'playing';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-paper px-5 py-8 text-ink dark:bg-night dark:text-bone">
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-4xl" aria-hidden>
          🕵️
        </span>
        <h1 className="font-serif text-3xl font-black tracking-tight">
          The Daily Alibi
        </h1>
        <p className="text-sm text-inksoft dark:text-bonesoft">
          A 3-minute logic mystery. One case, every day.
        </p>
      </div>

      <div className="w-full max-w-sm rounded-lg border-2 border-ink/70 bg-card p-4 shadow-[4px_4px_0_rgba(41,36,26,0.85)] dark:border-nightline dark:bg-nightcard dark:shadow-[4px_4px_0_rgba(0,0,0,0.6)]">
        {dailyCase ? (
          <>
            <p className="text-xs font-bold tracking-[0.18em] text-blood uppercase">
              Case #{dailyCase.caseNo} · {dailyCase.difficulty}
            </p>
            <p className="mt-1 font-serif text-xl leading-snug font-bold">
              {dailyCase.story.title}
            </p>
            <p className="mt-2 line-clamp-3 text-sm text-inksoft dark:text-bonesoft">
              {dailyCase.story.intro}
            </p>
          </>
        ) : (
          <p className="font-serif text-lg font-bold">
            Today's case file is being prepared…
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-inksoft dark:text-bonesoft">
          {player && player.streak > 0 && (
            <span>🔥 {player.streak}-day streak</span>
          )}
          {stats && stats.players > 0 && (
            <span>👥 {stats.players} detectives on the case</span>
          )}
          {finished && (
            <span className="stamp text-[10px] text-blood">
              {player.status === 'solved' ? 'Case closed' : 'Case cold'}
            </span>
          )}
        </div>
      </div>

      <button
        className="cursor-pointer rounded-full bg-blood px-6 py-3 text-base font-bold text-white shadow transition-colors hover:bg-blooddeep"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        {finished
          ? 'See how the case ended'
          : `Open the case file, ${context.username ?? 'detective'}`}
      </button>
      <p className="text-xs text-inksoft dark:text-bonesoft">
        5 questions. 1 accusation. No guessing required — pure logic.
      </p>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>,
);
