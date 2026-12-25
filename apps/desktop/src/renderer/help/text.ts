export const helpText = {
  title: 'Help',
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
    {
      button: 'Add photos',
      words: 'Start here. Add your photos, then click one to put it on the page.',
    },
    {
      button: 'Auto-sort',
      words: 'Or let the app sort all of them into pages. One undo takes it back.',
    },
    { button: 'Layouts', words: 'Click an arrangement here to use it on the open page.' },
    { button: 'Export', words: 'When the book is finished, make the files for a printer here.' },
  ],
}
