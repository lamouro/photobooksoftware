import { useState } from 'react'
import { changeSettings, useSettings } from '../settings.ts'
import type { MenuItem } from '../ui/Menu.tsx'
import { helpText } from './text.ts'
import { Tour } from './Tour.tsx'
import { useShortcutList } from './useShortcutList.tsx'

const isDrafting = location.hash === '#draft'

export function useHelp(readOnly: boolean) {
  const { tourDone = false } = useSettings()
  const [isAsked, setAsked] = useState(false)
  const [isPutOff, setPutOff] = useState(isDrafting || readOnly)
  const { show, dialog } = useShortcutList()
  const items: MenuItem[] = [
    { name: helpText.open, startsGroup: true, onChoose: () => void window.home.showHelp(null) },
    { name: helpText.shortcutsKey, onChoose: show },
    { name: helpText.showTour, onChoose: () => setAsked(true) },
  ]
  return {
    items,
    screens: (
      <>
        {(isAsked || (!tourDone && !isPutOff)) && (
          <Tour
            takesFocus={isAsked}
            onEnd={() => {
              setAsked(false)
              setPutOff(true)
              changeSettings({ tourDone: true })
            }}
          />
        )}
        {dialog}
      </>
    ),
  }
}
