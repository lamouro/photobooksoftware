import { networkInterfaces } from 'node:os'
import type { PhoneNetwork } from '../../shared/phone.ts'

export type HomeNetwork = PhoneNetwork & { prefix: number }

const privateAddress = /^(?:10|172\.(?:1[6-9]|2\d|3[01])|192\.168)\./
const usual = /wi-?fi|wlan|wlp|wireless/i
const virtual = /vethernet|virtual|vmware|vbox|hyper-v|wsl|docker|vpn|tailscale|zerotier|bluetooth/i
const rank = ({ name }: HomeNetwork) => (virtual.test(name) ? 2 : usual.test(name) ? 0 : 1)

export const homeNetworks = (all = networkInterfaces()): HomeNetwork[] =>
  Object.entries(all)
    .flatMap(([name, addresses = []]) =>
      addresses
        .filter(
          ({ family, internal, address }) =>
            family === 'IPv4' && !internal && privateAddress.test(address),
        )
        .map(({ address, cidr }) => ({ name, address, prefix: Number(cidr?.split('/')[1] ?? 24) })),
    )
    .toSorted((a, b) => rank(a) - rank(b))
