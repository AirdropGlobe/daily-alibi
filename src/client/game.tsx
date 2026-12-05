import './index.css';

import { navigateTo, showToast } from '@devvit/web/client';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  AccuseResponse,
  InitResponse,
  PlayerState,
  Reveal,
} from '../shared/api';
import {
  ATTR_LABEL,
  namedSentence,
  possibleCulprits,
  type Attr,
  type RevealedFact,
} from '../shared/engine';

const ATTRS: Attr[] = ['location', 'item', 'drink'];
const ATTR_ICON: Record<Attr, string> = {
  location: '📍',
  item: '🎒',
  drink: '🥤',
};

const prettyDate = (dateKey: string): string =>
  new Date(`${dateKey}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

export const App = () => {
  const [data, setData] = useState<InitResponse | null>(null);
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [selectedSuspect, setSelectedSuspect] = useState<string | null>(null);
  const [selectedAttr, setSelectedAttr] = useState<Attr>('location');
  const [armedAccuse, setArmedAccuse] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as InitResponse;
        if (json.type !== 'init') throw new Error('Unexpected response');
        setData(json);
        setPlayer(json.player);
        if (json.reveal) setReveal(json.reveal);
        setSelectedSuspect(json.dailyCase.suspects[0]?.id ?? null);
      } catch (err) {
        console.error('Failed to load game', err);
        setLoadError(true);
      }
    };
    void load();
  }, []);

  const dailyCase = data?.dailyCase;
  const knownFacts: RevealedFact[] = useMemo(() => {
    if (!dailyCase || !player) return [];
    return [...dailyCase.freeFacts, ...player.revealed];
  }, [dailyCase, player]);

  const stillPossible = useMemo(() => {
    if (!dailyCase || !player || player.status !== 'playing') return null;
    return new Set(
      possibleCulprits(dailyCase.suspects, dailyCase.clues, knownFacts),
    );
  }, [dailyCase, player, knownFacts]);

  const factFor = (suspectId: string, attr: Attr): string | null =>
    knownFacts.find((f) => f.suspectId === suspectId && f.attr === attr)
      ?.value ?? null;

  const truthFor = (suspectId: string) =>
    reveal?.truth.find((t) => t.suspectId === suspectId) ?? null;

  const playing = player?.status === 'playing';
  const questionsLeft = dailyCase
    ? dailyCase.questionBudget - (player?.questionsUsed ?? 0)
    : 0;

  const ask = async () => {
    if (!selectedSuspect || !playing || busy || questionsLeft <= 0) return;
    setBusy(true);
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suspectId: selectedSuspect, attr: selectedAttr }),
      });
      const json = (await res.json()) as
        | { type: 'ask'; fact: RevealedFact; questionsUsed: number }
        | { status: 'error'; message: string };
      if (!res.ok || !('type' in json) || json.type !== 'ask') {
        showToast({
          text:
            'message' in json ? json.message : 'Could not ask that question',
        });
        return;
      }
      setPlayer((prev) =>
        prev
          ? {
              ...prev,
              questionsUsed: json.questionsUsed,
              revealed: [...prev.revealed, json.fact],
            }
          : prev,
      );
    } catch (err) {
      console.error('Ask failed', err);
      showToast({ text: 'Network hiccup — try again' });
    } finally {
      setBusy(false);
    }
  };

  const accuse = async (suspectId: string) => {
    if (!playing || busy) return;
    if (armedAccuse !== suspectId) {
      setArmedAccuse(suspectId);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/accuse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suspectId }),
      });
      const json = (await res.json()) as
        | AccuseResponse
        | { status: 'error'; message: string };
      if (!res.ok || !('type' in json) || json.type !== 'accuse') {
        showToast({
          text:
            'message' in json ? json.message : 'Could not record accusation',
        });
        return;
      }
      setPlayer(json.player);
      setReveal({
        culpritId: json.culpritId,
        culpritName: json.culpritName,
        motive: json.motive,
        truth: json.truth,
      });
      setData((prev) => (prev ? { ...prev, stats: json.stats } : prev));
      setArmedAccuse(null);
    } catch (err) {
      console.error('Accuse failed', err);
      showToast({ text: 'Network hiccup — try again' });
    } finally {
      setBusy(false);
    }
  };

  const shareText = (): string => {
    if (!dailyCase || !player) return '';
    if (player.status === 'solved') {
      return `🕵️ The Daily Alibi — Case #${dailyCase.caseNo}: CASE CLOSED in ${player.questionsUsed} question${player.questionsUsed === 1 ? '' : 's'}${player.streak > 1 ? ` · 🔥 ${player.streak}-day streak` : ''}. A new case drops tomorrow — can you crack it with pure logic?`;
    }
    return `🕵️ The Daily Alibi — Case #${dailyCase.caseNo}: the culprit walked free today. A new case drops tomorrow.`;
  };

  const copyResult = async () => {
    try {
      await navigator.clipboard.writeText(shareText());
      showToast({ text: 'Result copied — paste it in the comments!' });
    } catch {
      showToast({ text: 'Copy not available here' });
    }
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-6 text-center text-ink dark:bg-night dark:text-bone">
        <p className="font-serif text-lg font-bold">
          The case file could not be opened. Please reopen the post and try
          again.
        </p>
      </div>
    );
  }

  if (!data || !dailyCase || !player) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper p-6 text-ink dark:bg-night dark:text-bone">
        <p className="animate-pulse font-serif text-lg font-bold">
          Opening today's case file…
        </p>
      </div>
    );
  }

  const stats = data.stats;
  const maxHist = Math.max(1, ...stats.histogram);

  return (
    <div className="min-h-screen bg-paper text-ink dark:bg-night dark:text-bone">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-5">
        {/* header */}
        <header className="flex flex-wrap items-end justify-between gap-2 border-b-4 border-double border-ink/60 pb-3 dark:border-bone/40">
          <div>
            <h1 className="font-serif text-2xl font-black tracking-tight">
              🕵️ The Daily Alibi
            </h1>
            <p className="text-xs font-bold tracking-[0.16em] text-inksoft uppercase dark:text-bonesoft">
              Case #{dailyCase.caseNo} · {prettyDate(dailyCase.dateKey)} ·{' '}
              {dailyCase.difficulty}
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm font-bold">
            {player.streak > 0 && <span>🔥 {player.streak}</span>}
            {player.totalSolved > 0 && (
              <span className="text-inksoft dark:text-bonesoft">
                🏅 {player.totalSolved} solved
              </span>
            )}
          </div>
        </header>

        {/* story */}
        <section className="rounded-lg border-2 border-ink/70 bg-card p-4 shadow-[4px_4px_0_rgba(41,36,26,0.85)] dark:border-nightline dark:bg-nightcard dark:shadow-[4px_4px_0_rgba(0,0,0,0.6)]">
          <h2 className="font-serif text-xl font-bold">
            {dailyCase.story.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed">{dailyCase.story.intro}</p>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-bold text-blood">
              How to play
            </summary>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-inksoft dark:text-bonesoft">
              <li>
                Every suspect has a whereabouts, an item, and a drink — and no
                two suspects share the same one.
              </li>
              <li>
                Read the evidence, then spend your {dailyCase.questionBudget}{' '}
                questions to reveal facts. Suspects get cleared automatically
                when the logic rules them out.
              </li>
              <li>
                Accuse when you are sure — you get exactly{' '}
                <strong>one</strong> accusation per day. Every case is solvable
                by pure logic, no guessing needed.
              </li>
            </ul>
          </details>
        </section>

        {/* evidence */}
        <section className="rounded-lg border border-ink/40 bg-parchment p-4 dark:border-nightline dark:bg-nightcard">
          <h3 className="text-xs font-black tracking-[0.18em] uppercase">
            📌 Evidence board
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {dailyCase.clues.map((clue, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden>🔎</span>
                <span>{clue.text}</span>
              </li>
            ))}
            {dailyCase.freeFacts.map((fact, i) => {
              const suspect = dailyCase.suspects.find(
                (s) => s.id === fact.suspectId,
              );
              return (
                <li key={`w${i}`} className="flex gap-2">
                  <span aria-hidden>👁️</span>
                  <span>
                    Witnesses confirm:{' '}
                    {namedSentence(
                      suspect?.name ?? 'Someone',
                      fact.attr,
                      fact.value,
                      false,
                    )}
                    .
                  </span>
                </li>
              );
            })}
          </ul>
          {playing && stillPossible && (
            <p className="mt-3 text-xs font-bold text-inksoft dark:text-bonesoft">
              Detectives still suspect {stillPossible.size} of{' '}
              {dailyCase.suspects.length} people.
            </p>
          )}
        </section>

        {/* result */}
        {!playing && reveal && (
          <section className="rounded-lg border-2 border-blood bg-card p-4 dark:border-blood dark:bg-nightcard">
            <span
              className={`stamp text-sm ${player.status === 'solved' ? 'text-blood' : 'text-inksoft dark:text-bonesoft'}`}
            >
              {player.status === 'solved'
                ? 'Case closed'
                : 'The culprit walked free'}
            </span>
            <p className="mt-3 font-serif text-lg font-bold">
              It was {reveal.culpritName} — who {reveal.motive}
            </p>
            <p className="mt-1 text-sm text-inksoft dark:text-bonesoft">
              {player.status === 'solved'
                ? `You cracked it with ${player.questionsUsed} question${player.questionsUsed === 1 ? '' : 's'}. ${stats.solvedPct}% of detectives who finished today solved the case.`
                : `Only ${stats.solvedPct}% of detectives who finished today solved the case. The full truth is on the suspect cards below.`}
            </p>
            {stats.players > 0 && (
              <div className="mt-3">
                <p className="text-xs font-bold tracking-wide text-inksoft uppercase dark:text-bonesoft">
                  Solved in N questions (today)
                </p>
                <div className="mt-1 space-y-1">
                  {stats.histogram.map((count, q) => (
                    <div key={q} className="flex items-center gap-2 text-xs">
                      <span className="w-3 font-bold">{q}</span>
                      <div
                        className="h-3 rounded bg-brass"
                        style={{
                          width: `${Math.max(2, (count / maxHist) * 100)}%`,
                        }}
                      />
                      <span>{count}</span>
                      {player.status === 'solved' &&
                        player.questionsUsed === q && <span>← you</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                className="cursor-pointer rounded-full bg-blood px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-blooddeep"
                onClick={copyResult}
              >
                📋 Copy my result
              </button>
              <button
                className="cursor-pointer rounded-full border-2 border-ink/60 px-4 py-2 text-sm font-bold transition-colors hover:bg-parchment dark:border-bone/50 dark:hover:bg-nightline"
                onClick={() =>
                  navigateTo(
                    `https://www.reddit.com/r/${data.subredditName}/comments/${data.postId}`,
                  )
                }
              >
                💬 Discuss in the comments
              </button>
            </div>
            <p className="mt-3 text-sm font-bold">
              Case #{dailyCase.caseNo + 1} drops tomorrow.{' '}
              {player.streak > 0 &&
                `Keep the 🔥 ${player.streak}-day streak alive!`}
            </p>
          </section>
        )}

        {/* suspects */}
        <section>
          <h3 className="mb-2 text-xs font-black tracking-[0.18em] uppercase">
            The suspects{' '}
            {playing && (
              <span className="font-normal normal-case text-inksoft dark:text-bonesoft">
                — tap a card to question that suspect
              </span>
            )}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {dailyCase.suspects.map((suspect) => {
              const cleared =
                playing && stillPossible && !stillPossible.has(suspect.id);
              const isCulprit = reveal?.culpritId === suspect.id;
              const truth = truthFor(suspect.id);
              const selected = selectedSuspect === suspect.id;
              return (
                <article
                  key={suspect.id}
                  onClick={() => playing && setSelectedSuspect(suspect.id)}
                  className={`relative rounded-lg border-2 bg-card p-3 dark:bg-nightcard ${
                    selected && playing
                      ? 'border-blood shadow-[3px_3px_0_rgba(179,57,46,0.7)]'
                      : 'border-ink/50 dark:border-nightline'
                  } ${cleared ? 'opacity-55' : ''} ${playing ? 'cursor-pointer' : ''}`}
                >
                  {cleared && (
                    <span className="stamp absolute top-2 right-2 text-[10px] text-brass">
                      Cleared
                    </span>
                  )}
                  {isCulprit && (
                    <span className="stamp absolute top-2 right-2 text-[10px] text-blood">
                      Culprit
                    </span>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="text-3xl" aria-hidden>
                      {suspect.emoji}
                    </span>
                    <div>
                      <h4 className="font-serif text-lg leading-tight font-bold">
                        {suspect.name}
                      </h4>
                      <p className="text-[11px] leading-tight text-inksoft dark:text-bonesoft">
                        {suspect.persona}
                      </p>
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm">
                    {ATTRS.map((attr) => {
                      const value =
                        factFor(suspect.id, attr) ??
                        (truth ? truth[attr] : null);
                      return (
                        <li key={attr} className="flex items-center gap-2">
                          <span aria-hidden>{ATTR_ICON[attr]}</span>
                          <span className="w-24 text-xs font-bold tracking-wide text-inksoft uppercase dark:text-bonesoft">
                            {ATTR_LABEL[attr]}
                          </span>
                          <span
                            className={
                              value
                                ? 'font-semibold'
                                : 'text-inksoft italic dark:text-bonesoft'
                            }
                          >
                            {value ?? 'unknown'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {playing && (
                    <button
                      className={`mt-3 w-full cursor-pointer rounded-full px-3 py-1.5 text-sm font-bold transition-colors ${
                        armedAccuse === suspect.id
                          ? 'bg-blood text-white hover:bg-blooddeep'
                          : 'border-2 border-blood text-blood hover:bg-blood hover:text-white'
                      }`}
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        void accuse(suspect.id);
                      }}
                    >
                      {armedAccuse === suspect.id
                        ? `⚠️ Tap again to accuse ${suspect.name}`
                        : `Accuse ${suspect.name}`}
                    </button>
                  )}
                  {player.accusedId === suspect.id && !playing && (
                    <p className="mt-2 text-xs font-bold text-blood">
                      ← your accusation
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* interrogation */}
        {playing && (
          <section className="rounded-lg border-2 border-ink/70 bg-card p-4 dark:border-nightline dark:bg-nightcard">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold">Interrogation</h3>
              <p className="text-sm font-bold" aria-label="Questions left">
                {'❓'.repeat(questionsLeft)}
                {'▫️'.repeat(dailyCase.questionBudget - questionsLeft)}
                <span className="ml-2 text-inksoft dark:text-bonesoft">
                  {questionsLeft} left
                </span>
              </p>
            </div>
            {questionsLeft > 0 ? (
              <>
                <p className="mt-1 text-sm text-inksoft dark:text-bonesoft">
                  Ask about{' '}
                  <strong>
                    {dailyCase.suspects.find((s) => s.id === selectedSuspect)
                      ?.name ?? 'a suspect'}
                  </strong>
                  's…
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ATTRS.map((attr) => {
                    const known = selectedSuspect
                      ? factFor(selectedSuspect, attr) !== null
                      : false;
                    return (
                      <button
                        key={attr}
                        disabled={known || busy}
                        onClick={() => setSelectedAttr(attr)}
                        className={`cursor-pointer rounded-full px-3 py-1.5 text-sm font-bold transition-colors ${
                          selectedAttr === attr
                            ? 'bg-ink text-paper dark:bg-bone dark:text-night'
                            : 'border-2 border-ink/50 dark:border-bone/40'
                        } ${known ? 'cursor-not-allowed opacity-40' : ''}`}
                      >
                        {ATTR_ICON[attr]} {ATTR_LABEL[attr]}
                        {known ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
                <button
                  className="mt-3 w-full cursor-pointer rounded-full bg-blood px-4 py-2.5 font-bold text-white transition-colors hover:bg-blooddeep disabled:opacity-50"
                  disabled={
                    busy ||
                    !selectedSuspect ||
                    factFor(selectedSuspect, selectedAttr) !== null
                  }
                  onClick={() => void ask()}
                >
                  {busy ? 'Asking…' : 'Ask this question'}
                </button>
              </>
            ) : (
              <p className="mt-1 text-sm font-bold">
                Out of questions — time to make your one accusation count.
              </p>
            )}
          </section>
        )}

        <footer className="pb-2 text-center text-xs text-inksoft dark:text-bonesoft">
          A new case drops daily at 00:05 UTC · Built for Reddit's Game of the
          Day Hackathon
        </footer>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
