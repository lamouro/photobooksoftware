import { product } from '../packages/core/src/index.ts'

const { name } = product

export const readMeFirst = (setup: string, zip: string): string =>
  `READ ME FIRST

${name} is free and open source. It has no paid signature, so Windows warns
you the first time you run it.


TO INSTALL

1. Double-click ${setup}.
2. If Windows shows "Windows protected your PC", click "More info".
3. Click "Run anyway".
4. Choose a folder, or keep the one shown, and click Install.

You do not need an administrator password. Nothing else is downloaded.


IF THE SETUP FILE IS BLOCKED

1. Right-click ${zip} and choose "Extract All".
2. Open the "${name}" folder and double-click "${name}".
3. If Windows shows the same warning, click "More info", then "Run anyway".


TO UPDATE

Download the newer setup file and run it. Your books, settings and backups stay.


TO REMOVE

Open Windows Settings, then Apps, find ${name} and choose Uninstall. It asks
whether to keep your settings and backups. Your books are never deleted.


TO CHECK YOUR DOWNLOAD

SHA256SUMS.txt lists a code for each file. In PowerShell, this shows the code
of the setup file you have. The two should match:

    Get-FileHash ${setup}
`.replaceAll('\n', '\r\n')
