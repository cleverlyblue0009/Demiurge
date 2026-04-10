# Demiurge

Time Capsule Consciousness is a local-first prototype for a blank-slate AI that slowly learns a user's voice through conversation. It starts empty, stores each exchange verbatim, extracts patterns from what you say, and answers back using those learned patterns.

## What this first version includes

- A single-page chat interface with a glowing center circle that brightens as memory grows
- SQLite-backed storage for conversations, signals, and profile snapshots
- A lightweight learning engine that extracts emotions, people, topics, values, phrases, and style signals
- Pattern-driven response generation that leans on retrieved memories and learned voice traits
- A memory explorer and personality dashboard

## Run it

```bash
node server.js
```

Then open `http://localhost:3000`.

## Test it

```bash
npm.cmd test
```

## Notes

- The database is created locally at `data/time-capsule.sqlite`.
- The app uses Node's built-in `node:sqlite` module, so Node 24+ is recommended.
- This version focuses on text conversations first. Voice-note ingestion and conversation imports can be layered on top of the same memory model next.
