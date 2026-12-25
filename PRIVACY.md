# Privacy

The app runs on your PC. There is no account, no server, no usage tracking and no crash reporting. It does not check for updates.

## What leaves your PC

Today, nothing. The app sends no photos, text, names or settings anywhere.

The code has a short list of addresses it may reach: Anthropic (`api.anthropic.com`) and Google (`oauth2.googleapis.com`, `photospicker.googleapis.com` and the `lh` photo addresses on `googleusercontent.com`). They are there for two planned features, and nothing uses them yet. Requests to any other address are cancelled. Work offline, in Settings, cancels requests to these too.

One button opens a web page. “Open the printer’s instructions” opens a Blurb support page in your normal browser, and the rules of that site and your browser apply there.

## Planned, and only if you turn them on

- Google Photos: you sign in with Google and pick photos, which are copied to your PC.
- AI help: the photos or text you choose are sent to the AI provider whose key you added.

This page will be updated when either one is added.

## What is kept on your PC

- **Your books** are files in your Photo Books folder, or where you choose. A book holds your text, a preview of each photo you add, and a full copy of each photo you place. It also holds what the app read from a photo, such as its date, camera, tags and the place it was taken, and where the photo was on your PC. Anyone you give the book file to can read all of that.
- **The app’s own folder**, `%APPDATA%\Photo Book`, holds your settings, printer measurements, a print color profile if you chose one, the list of recent books with small cover pictures, and backups. A backup holds the book without the photos themselves.
- **The error log** is in the same folder and is never sent. It records what kind of error happened and where in the code, without the message, because a message could contain a name or a file path.

Your original photos are only read, never changed.

Uninstalling asks whether to keep or remove the app’s own folder. It never deletes your books.

GitHub, where the code and downloads live, has [its own privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
