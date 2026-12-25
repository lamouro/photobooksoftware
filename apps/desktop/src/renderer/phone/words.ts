import { product } from '@photobook/core'
import type { PhoneProblem } from '../../shared/phone.ts'
import { text } from '../text.ts'

const problems: Record<PhoneProblem, string> = {
  noNetwork: 'This PC is not on a home network. Connect it to your Wi-Fi, then press New code.',
  blocked: `${product.name} could not open the page on this network. Press New code to try again, or see the help below.`,
  idle: 'The link ended after 15 minutes without use. Press New code to go on.',
  notSaved: 'Adding photos stopped, so the link ended. Close this window to see why.',
}

export const words = {
  add: 'Add from a phone',
  problems,
  about:
    'Photos go straight from the phone to this PC over your home Wi-Fi, not over the internet.',
  before: [
    'Use the same Wi-Fi on the phone and on this PC. It should be your own, because the photos are not encrypted on their way.',
    `Windows may ask whether ${product.name} may use the network. Tick private networks only and press Allow. Windows can ask for an administrator password for this.`,
    'This PC answers devices on your home network only while this window is open, and stops after 15 minutes without use.',
  ],
  showCode: 'Show the code',
  steps: [
    'Point the phone’s camera at the code and tap the link.',
    'Choose photos on the page that opens.',
    'Keep the page open until they are copied.',
  ],
  code: 'Code to scan with the phone',
  opening: 'Opening the page',
  network: 'Network',
  networkName: (name: string, address: string) => `${name} (${address})`,
  newCode: 'New code',
  oneUse: 'Each code works for one phone. For another phone, press New code.',
  waiting: 'Waiting for a phone',
  connected: (copied: number, refused: number) =>
    [
      copied ? `Phone connected. ${text.photoCount(copied)} copied.` : 'Phone connected.',
      ...(refused ? [`${refused.toLocaleString('en')} left out.`] : []),
    ].join(' '),
  help: 'The page doesn’t open on the phone',
  helpLines: [
    'Check that the phone uses the same Wi-Fi, not mobile data or a guest network.',
    `If you pressed Cancel when Windows asked, Windows Firewall now blocks ${product.name}. Open Windows Security, Firewall & network protection, Allow an app through firewall, and tick Private beside ${product.name}. This needs an administrator.`,
    'Without an administrator, connect the phone with a cable and copy the photos to a folder, then use Add folder.',
  ],
}
