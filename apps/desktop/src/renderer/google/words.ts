import type {
  GoogleKeyFile,
  GooglePage,
  GooglePasted,
  GoogleProblem,
  GoogleStage,
} from '../../shared/google.ts'

type Step = {
  title: string
  help: string
  open?: { page: GooglePage; name: string }
  picture: { title: string; lines: string[]; button?: string }
}

const steps: Step[] = [
  {
    title: 'Make the key',
    help: 'Sign in with the account that holds your photos, choose Desktop app, accept Google’s terms and press Continue. Then press Download JSON. Google offers this file only once.',
    open: { page: 'key', name: 'Open Google Cloud' },
    picture: {
      title: 'OAuth client created',
      lines: ['Client ID', 'Client secret'],
      button: 'Download JSON',
    },
  },
  {
    title: 'Turn on the Google Photos Picker API',
    help: 'Check that the project of your key is chosen at the top of the page. Google calls it personal-mode-app unless you chose another. Then press Enable.',
    open: { page: 'api', name: 'Open the Picker API' },
    picture: { title: 'Google Photos Picker API', lines: [], button: 'Enable' },
  },
  {
    title: 'Add the key file here',
    help: 'Drop the downloaded file anywhere on this guide, or choose it. The app reads it once and then opens Google’s sign-in in your browser to test it. You can delete the file afterwards.',
    picture: { title: 'Downloads', lines: ['client_secret_….json'] },
  },
]

const problems: Record<GoogleProblem, { message: string; button: string }> = {
  offline: {
    message: 'Work offline is on, so Google Photos can’t be reached.',
    button: 'Turn off Work offline',
  },
  noInternet: {
    message: 'The internet connection was lost. Photos already added are safe.',
    button: 'Try again',
  },
  noKey: { message: 'Google Photos needs a free Google key first.', button: 'Set up' },
  wrongKey: {
    message:
      'Google didn’t accept this key. Add it again, or make a new one: Google deletes keys that aren’t used for six months.',
    button: 'Set up',
  },
  apiOff: {
    message: 'The Google Photos Picker API is not turned on in your Google project.',
    button: 'Open the Picker API',
  },
  noPhotosAccount: {
    message: 'This Google account doesn’t use Google Photos yet. Open Google Photos once first.',
    button: 'Try again',
  },
  declined: {
    message: 'Google wasn’t allowed to share the photos you pick, so nothing was added.',
    button: 'Sign in',
  },
  closedEarly: {
    message: 'You haven’t finished in the browser yet. Your place is kept.',
    button: 'Open the browser again',
  },
  expired: {
    message: 'Google closed this choice of photos after a while. Photos already added are safe.',
    button: 'Choose again',
  },
  signInEnded: {
    message: 'Google needs you to sign in again. Photos already added are safe.',
    button: 'Sign in',
  },
  revoked: {
    message: 'Access to Google Photos was taken away. Photos already added are safe.',
    button: 'Sign in',
  },
  notProtected: {
    message: 'Windows couldn’t encrypt your sign-in, so it wasn’t kept.',
    button: 'Try again',
  },
  busy: { message: 'Google Photos is busy. Photos already added are safe.', button: 'Try again' },
  failed: { message: 'Google Photos gave an answer the app can’t use.', button: 'Try again' },
}

const pasted: Record<GooglePasted | GoogleKeyFile, string> = {
  id: 'Client ID added.',
  secret: 'Client secret added.',
  both: 'Client ID and secret added.',
  neither: 'What you copied is not a client ID or a client secret of a Desktop app.',
  web: 'This key file is for a web application. Make a key again and choose Desktop app.',
  service:
    'This key file is for a service account, which can’t open anyone’s photos. Make a key and choose Desktop app.',
  noSecret:
    'This key file has no client secret. Google puts it in the file only when the key is made, so make a new key and press Download JSON there.',
  otherFile: 'This is not the key file that Google offers for a Desktop app.',
  tooLarge: 'This file is too large to be a Google key file.',
  unreadable: 'This file couldn’t be opened.',
  notProtected: 'Windows couldn’t encrypt this, so it wasn’t kept.',
}

const stages: Record<Exclude<GoogleStage, 'download'>, string> = {
  signIn: 'Sign in to Google in your browser, then come back here.',
  choose: 'Choose photos in your browser and press Done there. They are added here.',
}

export const words = {
  steps,
  problems,
  pasted,
  stages,
  add: 'Add from Google Photos',
  short: 'Google Photos',
  title: 'Set up Google Photos',
  about:
    'Google lets an app receive photos only with a key, which is free and made once. It then gives the app only the photos you pick, never your whole library.',
  download:
    'Without a key: download an album from Google Photos, or use Google Takeout, and drop the zip files on your book.',
  place:
    'Google takes the place out of these photos, so they can’t be grouped by where they were taken.',
  key: 'Google key',
  guide: 'How to make a key',
  noKey: 'No key yet',
  idShown: (end: string) => `Client ID ending in ${end}`,
  secretMissing: 'The client secret is missing.',
  idMissing: 'The client ID is missing.',
  keyHelp: 'Windows encrypts the key and your sign-in for your account. They are never in a book.',
  chooseFile: 'Choose key file',
  pasteHelp:
    'Or copy the client ID and press *Paste*, then the client secret and *Paste* again. Then press *Test*.',
  paste: 'Paste',
  test: 'Test',
  testing: 'Finish in your browser',
  works: 'Works. You are signed in.',
  removeKey: 'Remove key',
  signedIn: 'You are signed in to Google Photos.',
  signedOut: 'You are not signed in.',
  signOut: 'Sign out',
  revoked: 'Signed out here and at Google.',
  notRevoked: 'Signed out here, but Google didn’t confirm it. Remove the app on Google’s page too.',
  openAccess: 'Open Google’s page',
  openAgain: 'Open the browser again',
  choosePhotos: 'Choose photos',
}
