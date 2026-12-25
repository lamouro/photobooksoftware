# Secrets

A key never passes through a chat, a log or a commit, and nobody is asked to paste one anywhere but the vault's own page.

- Keys live in a vault (Infisical, 1Password, Doppler, or the platform's own store). Code reads them by name from the
  environment.
- A command gets them only through its own environment: `infisical run --env=dev -- <command>`. When the command might
  print them, use the wrapper, which hands over only the named keys and hides them in the output:

  ```
  python3 .claude/skills/feedback-loop/scripts/with_secrets.py --from "<command that prints the vault as JSON>" --only DEPLOY_KEY -- <command>
  ```

  `--from` must print one object, `{"NAME": "value"}`.
- Put a fake key named `LOOP_CANARY` in the vault: a long random string that opens nothing. At the end, run
  `loop.py canary` through the same wrapper. It searches the project, its git history and Claude Code's transcripts for it.
  If it turns up, real keys can leak the same way: fix the leak, then change every key that was in use.
- Before reading or screenshotting a dashboard that shows a key, hide the value on the page.
- Before changing anything in a browser dashboard, check that it is signed in to the same account the command line uses.
- Use a service's own command line or connector first, and the browser only when there is neither.
