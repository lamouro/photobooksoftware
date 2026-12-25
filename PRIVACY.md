# Privacy

The app runs on your PC. There is no account, no server, no usage tracking and no crash reporting. It does not check for updates.

## What leaves your PC

Nothing, unless you use writing help from Claude or Google Photos. Writing help is off until you add your own Anthropic key or choose a model on this PC, and Google Photos until you add your own Google key.

### Writing help

When you press a button for suggestions, the app sends what that task needs to Anthropic (`api.anthropic.com`):

- for captions, chapter names, titles and choosing photos: small copies of the photos, 1024 pixels at most, without location, camera details or file name
- for every task: the wording, notes and language you set, and the text it works on, such as a text box, chapter names and dates, or captions you wrote

Before the first time, the app asks for your agreement. Every time, it shows how many photos are sent and the estimated cost. The test button and the list of models use your key but send none of your photos or text.

The account is yours, so [Anthropic’s privacy terms](https://www.anthropic.com/legal/privacy) apply. One of the two models needs an account that lets Anthropic keep what is sent for 30 days, and the app says so where you choose the model.

#### With a model on this PC

In AI settings you can choose a model that runs on your own PC through [Ollama](https://ollama.com), a separate free app, instead of Claude. The app then sends the same small photos and text only to Ollama on this PC (`127.0.0.1`, port 11434), and nothing to Anthropic. Ollama can also pass requests on to models in its own cloud. The app leaves those out of the list and asks Ollama before every request whether the model runs here. Ollama has its own privacy rules for everything else it does.

### Photos from a phone

When you press Add from a phone and then Show the code, your PC opens a small page for your phone. The photos go from the phone to your PC over your home network, not over the internet or through any service.

- The page exists only while that window is open. It ends when you close the window, and after 15 minutes without use.
- It uses one private home address of your PC, on a random port, and ignores devices outside that home network.
- The link holds a random code that works for one phone, once. New code ends the old link.
- It takes photos only, checked by their content, up to 256 MB each, and up to 2,000 photos or 20 GB for each code.
- The connection is not encrypted, so someone else on the same network could read the photos on their way. Use your own Wi-Fi, not one in a hotel or café.

Work offline does not switch this off, because it uses no internet.

### Google Photos

When you press Add from Google Photos, your normal browser opens Google’s own pages, where you sign in and pick photos. The app never sees your password. It asks Google only for permission to read the photos you pick, then downloads those to your PC. None of your books or other photos are sent.

The app sends Google your client ID and secret, your sign-in, and the number of your current choice of photos. It deletes that choice at Google when it is finished. Sign out, in Settings, deletes the sign-in on your PC and cancels it at Google. If Google can’t be reached then, the app says so and links to the Google page where you can remove it.

[Google’s privacy policy](https://policies.google.com/privacy) applies to your account. Adding a Google download that you unpacked or kept as a zip file uses no internet.

### Addresses

The app can reach only a short list of addresses: Anthropic, and Google (`oauth2.googleapis.com`, `photospicker.googleapis.com` and the `lh` photo addresses on `googleusercontent.com`). The Google ones are used only for Google Photos. Besides these, it can ask Ollama on this PC. Requests to any other address are cancelled. Work offline, in Settings, cancels requests to these too.

Some buttons open a web page in your normal browser: the printer’s instructions, the printer’s upload page, the Anthropic pages for keys and billing, Ollama’s download page, and the Google pages for making a key, signing in and picking photos. The app sends them nothing. You upload your book files yourself, and the rules of that site and your browser apply there.

## What is kept on your PC

- **Your books** are files in your Photo Books folder, or where you choose. A book holds your text, a preview of each photo you add, and a full copy of each photo you place or add from Google or a phone. It also holds what the app read from a photo, such as its date, camera, tags and the place it was taken, where the photo was on your PC, and any order numbers you noted. Anyone you give the book file to can read all of that.
- **The app’s own folder**, `%APPDATA%\Photo Book`, holds your settings, printer measurements, a print color profile if you chose one, the list of recent books with small cover pictures, and backups. A backup holds the book without the photos themselves.
- **Writing help** keeps its choices, what you spent, and finished captions in the same folder. Your Anthropic key is there too, encrypted by Windows for your account. The app reads your clipboard only when you press Paste key.
- **Google Photos** keeps your client ID, client secret and sign-in in the same folder, encrypted by Windows for your account. They are never in a book, a log or a file you export. Photos from Google or a phone on their way into a book, and unpacked zip files, wait in the folder `Unpacked` there and are deleted right after.
- **Files you export** go in the folder you choose. An Illustrator package holds copies of the placed photos. A complete copy is a book file, so it holds everything a book holds.
- **The error log** is in the same folder and is never sent. It records what kind of error happened and where in the code, without the message, because a message could contain a name or a file path.

Your original photos are only read, never changed.

Uninstalling asks whether to keep or remove the app’s own folder. It never deletes your books.

GitHub, where the code and downloads live, has [its own privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
