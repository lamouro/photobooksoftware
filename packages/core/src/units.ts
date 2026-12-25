export const points = { pt: 1, in: 72, cm: 72 / 2.54, mm: 72 / 25.4 }
export type Unit = keyof typeof points

export const toPoints = (amount: number, unit: Unit): number => amount * points[unit]
export const fromPoints = (amount: number, unit: Unit): number => amount / points[unit]
