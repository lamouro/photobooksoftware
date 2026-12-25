import { bundleApp } from './bundle-app.ts'
import { requestedVersion } from './version.ts'

await bundleApp(requestedVersion())
