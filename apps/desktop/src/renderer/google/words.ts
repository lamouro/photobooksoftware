import type { GooglePage, GooglePasted, GoogleProblem, GoogleStage } from '../../shared/google.ts'

type Step = {
  title: string
  help: string
  open?: { page: GooglePage; name: string }
  picture: { title: string; lines: string[]; button?: string }
}

const steps: Step[] = [
  {
    title: 'Create a project',
    help: 'Sign in to Google Cloud with the account that holds your photos. Any project name will do, and it is free.',
    open: { page: 'project', name: 'Open Google Cloud' },
    picture: { title: 'New project', lines: ['Project name'], button: 'Create' },
  },
  {
    title: 'Turn on the Google Photos Picker API',
    help: 'Check that your new project is chosen at the top of the page, then press Enable.',
    open: { page: 'api', name: 'Open the Picker API' },
    picture: { title: 'Google Photos Picker API', lines: [], button: 'Enable' },
  },
  {
    title: 'Say who may use it',
    help: 'Press Get started if Google shows it, give the app any name and choose Personal if Google offers it. If not, choose External and add your own address as a test user. You then sign in again every 7 days.',
    open: { page: 'audience', name: 'Open Audience' },
    picture: { title: 'Audience', lines: ['● Personal', '○ External'], button: 'Next' },
  },
  {
    title: 'Create a client ID',
    help: 'Choose Desktop app as the type.',
    open: { page: 'client', name: 'Open Clients' },
    picture: { title: 'Create client', lines: ['Type: Desktop app'], button: 'Create' },
  },
  {
    title: 'Paste the ID and the secret here',
    help: 'Copy the client ID and press Paste, then do the same with the client secret. Then press Test, which opens Google’s sign-in in your browser.',
    picture: { title: 'Client created', lines: ['Client ID', 'Client secret'] },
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
    message: 'Google didn’t accept the client ID and secret. Copy both again.',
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

const pasted: Record<GooglePasted, string> = {
  id: 'Client ID added.',
  secret: 'Client secret added.',
  both: 'Client ID and secret added.',
  neither: 'What you copied is not a client ID or a client secret of a Desktop app.',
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
    'Pick photos in Google Photos and they are copied into your book. This needs a free Google key that you make once.',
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
  paste: 'Paste',
  test: 'Test',
  testing: 'Finish in your browser',
  works: 'Works. You are signed in.',
  removeKey: 'Remove key',
  signedIn: 'You are signed in to Google Photos.',
  signedOut: 'You are not signed in.',
  signOut: 'Sign out',
  revoked: 'Signed out here and at Google.',
  notRevoked:
    'Signed out here, but Google couldn’t be reached. Remove the app on Google’s page too.',
  openAccess: 'Open Google’s page',
  openAgain: 'Open the browser again',
  choosePhotos: 'Choose photos',
}
