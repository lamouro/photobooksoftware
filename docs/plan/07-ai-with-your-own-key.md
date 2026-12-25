# 7. AI with your own key

Written suggestions come from an AI service using a key the person pastes in. The app works fully without one, and nothing is sent until a button is pressed.

## Setting it up

1. Settings, AI, “Add a key”. A short note says the key belongs to the person and usage is billed by the provider, not by this app.
2. A link opens the provider’s key page in the browser.
3. Paste the key. It shows as dots with only the last 4 characters visible.
4. **Test** makes one tiny request and answers “Works” or says exactly what is wrong.
5. Choose a model and a spending limit per book.

| ID | Rule |
| --- | --- |
| KEY-1 | The key is encrypted by Windows for this user account and stored in app settings, never in a book, backup, log, export or diagnostic copy. |
| KEY-2 | The key goes only to the provider’s own address, straight from this PC. |
| KEY-3 | The page-drawing part of the app never receives the key, only the results. |
| KEY-4 | Remove key deletes it at once. Other AI settings stay. |
| KEY-5 | Without a key, AI buttons sit behind one small “Add a key” link in the menu. No pop-ups and no repeated prompts. |
| KEY-6 | “Work offline” in Settings disables all of this. |

## Providers

The first build supports Claude, through Anthropic’s official library. The code sits behind a small provider layer so others can be added. The second is a model running on the person’s own PC through Ollama, which needs no key and costs nothing, but needs a capable computer.

| Model | Price per million tokens, in and out | About 200 photos |
| --- | --- | --- |
| Claude Opus 5.6 (default) | $4 and $20 | About $1 |
| Claude Haiku 5.5 | $0.10 and $0.50 | A few cents |

The last column is an estimate from photo size, before the small cost of the text returned. Prices were read in December 2026 and sit in one editable file in the app, dated on screen.

## The tools

| Tool | Input | Result |
| --- | --- | --- |
| Suggest captions | The photos on a page, a chapter or the book; optional names and notes the person typed | Three options per photo to pick, edit or skip |
| Name chapters | A few photos and dates from each chapter | Three names each |
| Title and subtitle | Chapter names and up to 12 key photos | Five pairs |
| Write a short intro | Chapter names, dates, the person’s notes | One paragraph, 60 to 120 words |
| Tidy my text | The selected text only | Spelling and grammar fixed, shown as changes to accept |
| Shorten or lengthen to fit | The selected text and box size | A version that fits the box |
| Help me choose | Small copies of up to 200 photos | A suggested set with a reason for each, as a filter in the library |
| Pick the best for Auto-sort | Small copies of all photos in the sort | A score and a short reason for each photo, used by Auto-sort |

Style choices: plain, warm, playful, or “match what I’ve written”. Length: a few words, one sentence, two sentences. Any language the model supports.

## Before, during and after

| ID | Rule |
| --- | --- |
| AIR-1 | The first use shows precisely what will be sent, and to whom. After that a one-line summary stays beside the button. |
| AIR-2 | Photos are shrunk to 1024 pixels on the long side, with location, camera data and file name removed. Originals are never sent. |
| AIR-3 | Every run shows an estimated cost first, such as “48 photos, about $0.25”. Above $1 it asks for a second confirmation. |
| AIR-4 | Actual usage reported by the provider is added to a running total per book and per month. |
| AIR-5 | At the spending limit, runs stop. Results already received are kept. This is the app’s own estimate; the provider’s console has the real bill and its own limit. |
| AIR-6 | Results appear as suggestions beside the page. Nothing changes until accepted. Accept all is one undo step. |
| AIR-7 | Photos go in batches of 8. Cancel stops after the current batch. Finished captions are saved, so a rerun only does what is missing. |
| AIR-8 | The app never states who someone is. Names come only from what the person types. |
| AIR-9 | The model is told not to invent places, dates or relationships. Captions that mention a place not in the notes are marked “check this”. |
| AIR-11 | Picking photos uses Claude Haiku 5.5 whichever model writes text, because it is the cheapest that can see photos. The person can change it in Settings. With a model on the PC chosen, that model is used and nothing is sent. |
| AIR-12 | Scores are kept in the book, so sorting again costs nothing and only new photos are sent. Near duplicates and blurry photos found on the PC are never sent. |
| AIR-13 | Auto-sort works with no key. The Haiku choice then shows one “Add a key” link, and picking on this PC stays available. If the run stops halfway, the scores so far are kept and the rest use the PC's own score. |
| AIR-10 | Text inside a photo, such as a sign, is treated as part of the picture and never as an instruction. |

## When something goes wrong

| Case | What the app does |
| --- | --- |
| Wrong or removed key | “This key was not accepted”, with a link to replace it |
| No credit | Says so and links to the provider’s billing page |
| Too many requests | Waits as long as the provider asks, up to 3 tries, with a visible countdown |
| Provider busy or offline | Two retries, then “Try again later”. Everything else keeps working. |
| Request declined by the model | Uses the provider’s own fallback; if that also declines, the photo is skipped and marked |
| Cut off or badly formed reply | One retry with fewer photos, then skipped and marked |
| Model retired | Lists the models the key can use and asks for a new choice |
| No internet | AI buttons are dimmed with the reason |

## Technical notes

- Replies must match a fixed structure, checked before use: photo number, options, and a confidence note.
- Thinking effort is set explicitly: low for captions and tidying, medium for choosing photos.
- Opus 5.6 requires the account to allow 30-day data retention. The setup page says so, because some business accounts do not.
- All automated tests use a pretend provider with recorded replies, so building and testing cost nothing. One real run needs a key and is a morning task.
