# 🕵️ The Daily Alibi

**A 3-minute logic mystery that drops on Reddit every day.**

Someone in town is lying about everything. Four suspects, one culprit, and a
board of evidence. Read the clues, spend your five questions wisely, and make
your one accusation count.

Built for **Reddit's Game of the Day Hackathon** on Devvit Web (React + Hono +
Redis).

## How to play

1. **Read the case.** Every day at 00:05 UTC a new case file opens — the same
   case for every detective, generated deterministically from the date.
2. **Study the suspects.** Each of the four suspects has a *whereabouts*, an
   *item they carried*, and a *drink* — and no two suspects share the same one.
3. **Check the evidence board.** A few witness-confirmed facts and detective
   clues are pinned there. Every statement is true.
4. **Ask up to 5 questions.** Pick a suspect and ask about their whereabouts,
   item, or drink to reveal a hard fact. Suspects are stamped **CLEARED**
   automatically the moment the logic rules them out.
5. **Accuse — once.** When the evidence points at one person, accuse them.
   A correct accusation closes the case; a wrong one lets the culprit walk.
6. **Come back tomorrow.** Solving builds your daily streak 🔥. The result
   card shows how the whole community did — what share of detectives cracked
   the case, and in how many questions.

**No guessing, ever.** Every daily case is produced by a generator with a
built-in logic solver: before a case is published, the engine proves that the
clues plus five well-chosen questions can isolate exactly one culprit. A full
year of daily cases (365/365) is verified solvable by the engine's test suite.

## Why it is a daily game

- **Fresh content daily** — a scheduler posts a new case at 00:05 UTC, and the
  case itself is derived from the date, so there is always a new mystery even
  in subreddits that installed the app months ago.
- **Streaks & stats in Redis** — per-player streaks, lifetime solves, daily
  participation, solve rate, and a "solved in N questions" histogram that
  makes every result card a community scoreboard.
- **Native Reddit loops** — one post per day, a shareable result line made
  for the comments, and a mod menu item ("Create today's Daily Alibi post")
  so any community can start the day's case on demand.

## Tech notes

- `src/shared/engine.ts` — the case generator + logic solver (pure TypeScript,
  no dependencies). Cases are seeded by UTC day index, so every player sees
  the same case without any content pipeline.
- `src/server/` — Hono API on Devvit Web: `/api/init`, `/api/ask`,
  `/api/accuse`. The solution never leaves the server; clients only receive
  facts they have legitimately uncovered. Player state, streaks, and daily
  stats live in Redis.
- `src/client/` — React splash (feed view) + expanded case-file UI with a
  detective dossier look: evidence board, suspect cards with live
  elimination stamps, interrogation panel, and a case-closed report with the
  community histogram.

## For moderators

Install the app, then use **"Create today's Daily Alibi post"** from the
subreddit menu to post today's case immediately. After that, a fresh case is
posted automatically every day at 00:05 UTC.
