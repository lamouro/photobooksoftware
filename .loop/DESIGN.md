# Design

Visual rules for every screen. They restate segment 11 of the plan as exact values. Raw values live only in `apps/desktop/src/renderer/tokens.css`; components use the token names.

## Tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--canvas` | #D9D9D9 | #2A2A2A | Around the page, always neutral |
| `--surface` | #FFFFFF | #1F1F1F | Panels, dialogs |
| `--surface-2` | #F3F3F3 | #292929 | Top bar, tab row, page column, inputs |
| `--line` | #D1D1D1 | #3D3D3D | Dividers, card borders |
| `--control-line` | #767676 | #8F8F8F | Borders of inputs and buttons |
| `--text` | #1B1B1B | #F2F2F2 | Main text |
| `--text-2` | #575757 | #BDBDBD | Secondary text |
| `--accent` | #0B6B6B | #4FC3C3 | Main action, selection, focus |
| `--on-accent` | #FFFFFF | #0A2626 | Text on accent |
| `--good` | #1E6B34 | #7BCB92 | With an icon or word |
| `--warn` | #8A5300 | #F0B45A | With an icon or word |
| `--bad` | #B3261E | #F2938C | With an icon or word |

- Type: 12, 13, 15, 20, 28 px in Segoe UI Variable, then Segoe UI, then system-ui. Weights 400 and 600. Body is 13.
- Spacing: steps of 4 px. Panels 12, dialogs 24.
- Radius: 6 controls, 10 dialogs, 0 pages.
- Shadow: one, for dialogs and menus only.
- Motion: 120 to 200 ms, off when the system asks for reduced motion.
- Control height: 32 px. Click targets at least 24 by 24 px.

## Components

One each, in `apps/desktop/src/renderer/ui/`: Button (primary, plain, quiet), IconButton (always with a tooltip), Field, Select, Slider, Switch, Tabs, Panel, Dialog, Menu, Banner (bottom bar message), Card (book or layout thumbnail), EmptyState, Progress, Tooltip. A screen uses these before adding anything new.

## Page types

- Home: top action row, then a card grid.
- Setup: numbered steps in one centered column, actions at the bottom right.
- Editor, from the top: top bar 44 px, tab row 36 px, strip 104 px, page tools 40 px, canvas, status bar 32 px. The page column on the left is 148 px wide and starts under the strip. The settings panel on the right is 264 px wide and is there only when it has something to show.
- In the strip: photos are 80 px high at their own shape, layouts are small page pictures 80 px high. A first button at the left end adds more of the same kind.
- Settings and guides: section list on the left, one column of fields.
- Dialog: title, one sentence, content, actions at the bottom right with the main action last.

The first approved screen of each type is saved in `.loop/refs/` and later screens follow it.

## Do and don't

- One primary button per screen or dialog. In the editor it is Export; in an empty book it is Add photos.
- A row of buttons holds one kind of thing. Groups are parted by a 1 px line, never by boxes in boxes.
- Accent marks action, selection and focus, never decoration.
- Status is never shown by color alone.
- No tinted canvas, gradients, or emoji in the interface.
- Labels are sentence case. Buttons are verbs.
- Every icon comes from the one bundled icon set at one line weight.
- Page guides: bleed red, trim black, safe area green, fold gray, each with a text label.
