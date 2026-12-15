# Chess Coach

A personal chess coach: Stockfish works out what's true about each position, and an AI coach (Claude for now) explains it in plain language. You play a ladder of engine strengths that starts below 1300, review your games (including pasted Lichess games), see the kinds of mistakes you repeat, and drill your own blunders with spaced repetition.

Status: planning. See [docs/PRD.md](docs/PRD.md) for the v1 plan and [CONTEXT.md](CONTEXT.md) for the project's vocabulary.

v1 runs as a Claude artifact; a native iOS app comes next. A choice of AI model, including open-weight models, is planned after v1.

## License

GPL-3.0, because the app bundles [Stockfish](https://stockfishchess.org/), which is GPL-3.0.
