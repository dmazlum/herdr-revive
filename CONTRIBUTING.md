# Contributing to Revive

- Report bugs through the [bug form](https://github.com/dmazlum/herdr-revive/issues/new?template=bug_report.yml). For security issues, follow [SECURITY.md](SECURITY.md).
- Run `npm test` with Node.js 20 or later. For dialog changes, follow the [development notes](README.md#development) and check the result in Herdr.
- For changes to an agent integration, name the agent version, OS, and shell tested. Check that an interrupted session returns to its original pane, a normal exit clears the record, and forking opens a separate session where supported.
- Keep pull requests focused. Describe the behavior that changed and how you verified it.
