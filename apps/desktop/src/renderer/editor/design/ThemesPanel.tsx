import type { Color, Theme } from '@photobook/core'
import {
  applyTheme,
  hardToRead,
  readThemeFile,
  recolorTheme,
  themeFromBook,
  themes,
  writeThemeFile,
} from '@photobook/layouts'
import { Ellipsis } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Menu } from '../../ui/Menu.tsx'
import { ColorField } from '../ColorField.tsx'
import { toHex } from '../hex.ts'
import { type Desk, sliding } from './desk.ts'
import './design.css'
import { FileInput } from './FileInput.tsx'
import { saveFile } from './files.ts'
import { NameDialog } from './NameDialog.tsx'
import { allLayouts, rememberTheme, savedThemes, useSavedThemes } from './saved.ts'
import { text } from './text.ts'
import { ThemeCards } from './ThemeCards.tsx'

const Swatches = ({ colors }: { colors: Color[] }) => (
  <svg aria-hidden viewBox={`0 0 ${colors.length} 1`} preserveAspectRatio="none">
    {colors.map((color, index) => (
      <rect key={index} x={index} width={1} height={1} fill={toHex(color)} />
    ))}
  </svg>
)

export function ThemesPanel({ desk }: { desk: Desk }) {
  const { book, sessionId, readOnly, commit, latest, tell } = desk
  const saved = useSavedThemes()
  const [isNaming, setNaming] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const { theme } = book
  const known = [...themes, ...saved]
  const all = theme && !known.some(({ id }) => id === theme.id) ? [theme, ...known] : known
  const hard = theme
    ? hardToRead({ ...theme, styles: Object.values(book.styles) }).map(({ name }) => name)
    : []

  const apply = (next: Theme, name: string, reset = false) => {
    const now = latest()
    commit(applyTheme(now, next, allLayouts(now), { reset }), name)
  }
  const recolor = (colors: Color[], slide?: string) => {
    const now = latest()
    if (!now.theme) return
    commit(
      applyTheme(now, recolorTheme(now.theme, colors), allLayouts(now)),
      text.steps.colors,
      slide ? sliding(slide) : {},
    )
  }

  return (
    <div className="design-panel">
      <div className="design-head">
        <p className="hint">{text.themeHelp}</p>
        <Menu
          icon={Ellipsis}
          label={text.themeActions}
          items={[
            { name: text.saveTheme, onChoose: () => setNaming(true) },
            { name: text.importTheme, onChoose: () => file.current?.click() },
            {
              name: text.exportTheme,
              disabled: !theme,
              onChoose: () => {
                const look = theme && themeFromBook(book, theme.name)
                if (look) saveFile(look.name, writeThemeFile(look))
              },
            },
            {
              name: text.deleteTheme,
              disabled: !saved.some(({ id }) => id === theme?.id),
              onChoose: () => {
                if (theme) savedThemes.remove(theme.id)
              },
            },
          ]}
        />
      </div>
      <fieldset className="page-settings" disabled={readOnly}>
        <ThemeCards
          label={text.theme}
          spec={book.spec}
          photos={book.photos}
          sessionId={sessionId}
          themes={all}
          chosen={theme?.id ?? null}
          onChoose={(next) => {
            rememberTheme(next.id)
            apply(next, text.steps.theme)
          }}
        />
        <section aria-label={text.themeColors}>
          <h2>{text.themeColors}</h2>
          {theme ? (
            <>
              <div className="theme-colors">
                {theme.colors.map((color, index) => (
                  <ColorField
                    key={index}
                    label={text.colorNumber(index + 1)}
                    color={color}
                    onChange={(next) => recolor(theme.colors.with(index, next), `color ${index}`)}
                  />
                ))}
              </div>
              {hard.length > 0 && (
                <p className="design-warning" role="status">
                  {text.hardToRead(hard.join(', '))}
                </p>
              )}
              <h2>{text.colorSets}</h2>
              <div className="color-sets">
                {known
                  .filter(({ colors }) => colors.length === theme.colors.length)
                  .map(({ id, name, colors }) => (
                    <button
                      key={id}
                      type="button"
                      aria-label={text.colorSet(name)}
                      title={text.colorSet(name)}
                      onClick={() => recolor(colors)}
                    >
                      <Swatches colors={colors} />
                    </button>
                  ))}
              </div>
              <Button onClick={() => apply(theme, text.steps.reset, true)}>
                {text.resetTheme}
              </Button>
              <p className="hint">{text.resetHelp}</p>
            </>
          ) : (
            <p className="hint">{text.noTheme}</p>
          )}
        </section>
      </fieldset>
      <FileInput
        input={file}
        onText={(content) => {
          const next = readThemeFile(content)
          if (next) savedThemes.put(next)
          else tell(text.badTheme)
        }}
      />
      {isNaming && (
        <NameDialog
          title={text.saveTheme}
          first={text.myTheme}
          onClose={() => setNaming(false)}
          onSave={(name) => savedThemes.put(themeFromBook(book, name))}
        />
      )}
    </div>
  )
}
