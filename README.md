# KCIS Robotics: 14683B match scouting

A public scouting page for VEX V5 team 14683B: the next match as a red-vs-blue scoreboard, every qualifier with partner and opponent standings, skills challenge scores, and the full division standings.

- `index.html` is the page. It reloads `data.json` every minute.
- `scripts/fetch.mjs` pulls the team's current event from the official [VEX Events API](https://events.vex.com/api/v2) and rewrites `data.json` when anything changes.
- `.github/workflows/update.yml` runs the fetch every 5 minutes on GitHub Actions and commits the result. GitHub Pages then serves the new data.

## Turning on automatic updates

1. Sign in at https://events.vex.com/api/v2 and use **Request Access** to get an API key.
2. In this repository on GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.
3. Name it `VEX_API_TOKEN` and paste the key as the value.
4. Open **Actions → Update standings → Run workflow** to test it right away.

Until the secret exists, the workflow does nothing and the page shows the last saved data.

To follow a different team, add `TEAM: <team number>` under the fetch step's `env` in the workflow.
