export const helpText = {
  title: 'Help',
  menu: 'Help (F1)',
  open: 'Open help',
  shortcuts: 'Keyboard shortcuts',
  shortcutsKey: 'Keyboard shortcuts (F1)',
  close: 'Close',
  showTour: 'Show the tour',
  tour: 'Tour',
  tip: (index: number, count: number) => `Tip ${index} of ${count}`,
  next: 'Next tip',
  end: 'End the tour',
  finish: 'Finish the tour',
  tips: [
    { button: 'Add photos', words: 'Start here. Add your photos, then drag one onto the page.' },
    {
      button: 'Auto-sort',
      words: 'Or let the app sort all of them into pages. One undo takes it back.',
    },
    { button: 'Layouts', words: 'Pick another arrangement for the open page here.' },
    { button: 'Export', words: 'When the book is finished, make the files for a printer here.' },
  ],
}
