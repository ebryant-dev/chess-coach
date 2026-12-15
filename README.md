# Chess Coach

A personal chess coach: Stockfish works out what's true about each position, and an AI coach (Claude for now) explains it in plain language. You play a ladder of engine strengths that starts below 1300, review your games (including pasted Lichess games), see the kinds of mistakes you repeat, and drill your own blunders with spaced repetition.

Status: v1.0 is done (ladder games, Lichess import, Reviews, the Coach, Themes and Drills), and Lessons from v1.1 are in place. See [docs/PRD.md](docs/PRD.md) for the plan and [CONTEXT.md](CONTEXT.md) for the project's vocabulary.

v1 runs as a Claude artifact; a native iOS app comes next. A choice of AI model, including open-weight models, is planned after v1.

## Development

Needs Node 22 or later.

```
npm install
npm run dev        # the app, without the Coach (that needs Claude)
npm test
npm run build      # one page plus the engine files, in dist/
npm run calibrate  # measures the gaps between the low Rungs
npm run positions  # rebuilds the Lesson positions (slow: Stockfish checks each one)
```

- `src/core/`: rules, Reviewer, Coach, Drills, ratings. No browser code, so it can move to iOS.
- `src/platform/`: Stockfish in a Web Worker, and Claude's storage and model access.
- `src/ui/`: the screens.

## License

GPL-3.0, because the app bundles [Stockfish](https://stockfishchess.org/), which is GPL-3.0.

Chess pieces by [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett), GPLv2+. Stockfish is built for the web by [stockfish.js](https://github.com/nmrugg/stockfish.js). Lesson positions come from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0). Move grading follows [Lichess](https://github.com/lichess-org/lila)'s published thresholds.
