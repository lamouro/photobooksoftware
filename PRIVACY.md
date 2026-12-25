# Privacy

The app runs on your PC. There is no account, no server, no usage tracking and no crash reporting. It does not check for updates.

## What leaves your PC

Nothing, unless you use writing help. It is off until you add your own Anthropic key.

### Writing help

When you press a button for suggestions, the app sends what that task needs to Anthropic (`api.anthropic.com`):

- for captions, chapter names, titles and choosing photos: small copies of the photos, 1024 pixels at most, without location, camera details or file name
- for every task: the wording, notes and language you set, and the text it works on, such as a text box, chapter names and dates, or captions you wrote

Before the first time, the app asks for your agreement. Every time, it shows how many photos are sent and the estimated cost. The test button and the list of models use your key but send none of your photos or text.

The account is yours, so [Anthropic’s privacy terms](https://www.anthropic.com/legal/privacy) apply. One of the two models needs an account that lets Anthropic keep what is sent for 30 days, and the app says so where you choose the model.

### Addresses

The app can reach only a short list of addresses: Anthropic, and Google (`oauth2.googleapis.com`, `photospicker.googleapis.com` and the `lh` photo addresses on `googleusercontent.com`). The Google ones are for a planned feature, and nothing uses them yet. Requests to any other address are cancelled. Work offline, in Settings, cancels requests to these too.

Some buttons open a web page in your normal browser: the printer’s instructions, the printer’s upload page, and the Anthropic pages for keys and billing. The app sends them nothing. You upload your book files yourself, and the rules of that site and your browser apply there.

## Planned, and only if you turn it on

- Google Photos: you sign in with Google and pick photos, which are copied to your PC.

This page will be updated when it is added.

## What is kept on your PC

- **Your books** are files in your Photo Books folder, or where you choose. A book holds your text, a preview of each photo you add, and a full copy of each photo you place. It also holds what the app read from a photo, such as its date, camera, tags and the place it was taken, where the photo was on your PC, and any order numbers you noted. Anyone you give the book file to can read all of that.
- **The app’s own folder**, `%APPDATA%\Photo Book`, holds your settings, printer measurements, a print color profile if you chose one, the list of recent books with small cover pictures, and backups. A backup holds the book without the photos themselves.
- **Writing help** keeps its choices, what you spent, and finished captions in the same folder. Your Anthropic key is there too, encrypted by Windows for your account. The app reads your clipboard only when you press Paste key.
- **Files you export** go in the folder you choose. An Illustrator package holds copies of the placed photos. A complete copy is a book file, so it holds everything a book holds.
- **The error log** is in the same folder and is never sent. It records what kind of error happened and where in the code, without the message, because a message could contain a name or a file path.

Your original photos are only read, never changed.

Uninstalling asks whether to keep or remove the app’s own folder. It never deletes your books.

GitHub, where the code and downloads live, has [its own privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
