export const placed =
  (values: Record<string, number | string>) =>
  (element: HTMLElement | null): void => {
    for (const [name, value] of Object.entries(values)) {
      element?.style.setProperty(name, typeof value === 'number' ? `${value}px` : value)
    }
  }

export const focusNow = (element: HTMLElement | null): void => element?.focus()

export const scrollNear = (element: HTMLElement | null): void =>
  element?.scrollIntoView({ block: 'nearest' })
