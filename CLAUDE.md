# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Tetris in vanilla JavaScript + HTML5 Canvas. No `package.json`, no build, no tests, no linter. The README and UI text are in Spanish; keep user-facing strings and docs in Spanish.

## Running

Open `index.html` directly, or serve statically (e.g. `python -m http.server 8000`) and visit `http://localhost:8000`. Verification is manual in the browser.

## Architecture

Three files, all coupled through DOM ids:

- `index.html` declares the elements `game.js` looks up by id at load time (`board`, `next-canvas`, `score`, `lines`, `level`, `overlay`, `overlay-title`, `overlay-score`, `restart-btn`). Renaming or removing an id breaks the script. `game.js` is loaded at the end of `<body>`, so it shows `#start-screen` (récords) and `init()` only runs when pressing «Jugar» (`started` gates the keydown handler). Records live in `localStorage` key `tetris.records` (`loadRecords`/`saveRecords`/`submitRecord`); `maxCombo` is tracked in `clearLines()`. Extra ids required: `start-screen`, `play-btn`, `reset-records-btn`, `name-entry`, `name-input`, `save-record-btn`, `go-records`, `go-records-table`, `go-records-stats`, `start-records-table`, `start-records-stats`.
- `game.js` is a single global-state script (`'use strict'`, no modules). Mutable state (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropInterval`, `animId`, …) lives in top-level `let`s and is reset in `init()`, which is also the restart handler.
- `style.css` holds the dark/retro theme; the `.hidden` class toggles the overlay.

Things that span the file and are easy to get wrong:

- **Piece encoding**: the board is a `ROWS × COLS` matrix of `0` or a color/type index 1–10. The same index selects the entry in `COLORS` and `PIECES`, and is stored in the shape matrices themselves (e.g. T is filled with `3`).
- **Lock flow**: every path that lands a piece (gravity in `loop`, `softDrop`, `hardDrop`) must go through `lockPiece()` → `merge()` → `clearLines()` → `spawn()`. `spawn()` detects game over (new piece collides) and calls `endGame()`.
- **Loop control**: `loop` self-schedules via `requestAnimationFrame` and stores the id in `animId`. Pause and game over `cancelAnimationFrame`; unpausing resets `lastTime` and calls `loop` directly. `init()` cancels any previous frame before starting a new one.
- **Scoring/speed** live in `clearLines()`: `LINE_SCORES[cleared] * level`, level = `floor(lines/10)+1`, `dropInterval = max(100, 1000 - (level-1)*90)`. Combo: `combo` counts consecutive locks that clear lines (reset to 0 on a lock without clears); line score is multiplied by `min(combo, COMBO_MAX)`; from x2 it triggers canvas effects (`drawComboFx`) and WebAudio sound (`playComboSound`). Soft drop gives 1 pt/row, hard drop 2 pts/row.
- **Rotation** is `rotateCW` plus horizontal kicks `[0, -1, 1, -2, 2]` in `tryRotate` (no SRS, no floor kicks).
- **Canvas size is hard-coded in HTML**: `COLS`/`ROWS`/`BLOCK` in `game.js` must match `<canvas id="board" width height>` (`COLS×BLOCK` by `ROWS×BLOCK`). The next-piece canvas is 120×120, drawn with a 30px block on a 4×4 grid.
