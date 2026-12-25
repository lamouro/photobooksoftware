# Outside reviewers

A model from another company misses different things. `third_party.py` gives it one pull request under the same rule as the
audits: a finding survives only with a failing repro and a word-for-word quote, both checked by the script.

```
python3 .claude/skills/feedback-loop/scripts/third_party.py <pull request number> --milestone M1 [--engine codex|gemini] [--dry-run]
```

It needs `gh` signed in and comments on the pull request unless `--dry-run` is given. Confirmed findings go to a fixer, then
`findings.py fixed` on the file it wrote in `.loop/audits/`. It refuses to run if a paid API key is set in the environment,
so it only ever uses the owner's own subscription.

It runs commands the outside model wrote, on this machine, with your keys removed from the environment. That is not a
sandbox, so review only your own pull requests.

**Codex** (ChatGPT plan), set up once by the owner: `npm install -g @openai/codex`, then `codex login` and "Sign in with
ChatGPT". The quota is small: we got about one review before it ran out.

**Gemini** (Google's Antigravity command line, `agy`), set up once by the owner: install it from antigravity.google, run
`agy`, sign in, and leave the data-sharing box unticked. In `/config`, turn Enable Telemetry off; while it is on, Google
may train on the code. We got about 3 reviews per 5 hours.
Google's terms allowed starting the unmodified `agy` from another tool when we read them on Dec 22 2026. Read section 6
again before relying on it. Never copy its sign-in to another program or share one account between people.
