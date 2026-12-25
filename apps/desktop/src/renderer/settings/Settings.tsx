import { ArrowLeft } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import type { About } from '../../shared/settings.ts'
import { AiSettings } from '../ai/AiSettings.tsx'
import { GoogleSettings } from '../google/GoogleSettings.tsx'
import { changeSettings, useSettings } from '../settings.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import { Slider } from '../ui/Slider.tsx'
import { Switch } from '../ui/Switch.tsx'
import './Settings.css'

type SectionId = keyof typeof text.sections

const entries = <T extends string>(names: Record<T, string>) =>
  Object.entries(names) as [T, string][]

function Row({
  name,
  value,
  help,
  children,
}: {
  name: string
  value?: string
  help?: string
  children: ReactNode
}) {
  return (
    <section className="settings-row" aria-label={name}>
      <h3>{name}</h3>
      {value && <p>{value}</p>}
      {help && <p className="settings-help">{help}</p>}
      <div className="settings-buttons">{children}</div>
    </section>
  )
}

function General() {
  const { units, theme, interfaceSize, booksFolder } = useSettings()
  return (
    <>
      <Select
        label={text.units}
        value={units}
        options={entries(text.unitNames)}
        onChange={(chosen) => changeSettings({ units: chosen })}
      />
      <Select
        label={text.theme}
        value={theme}
        options={entries(text.themes)}
        onChange={(chosen) => changeSettings({ theme: chosen })}
      />
      <Slider
        label={text.interfaceSize}
        value={interfaceSize}
        min={0.9}
        max={1.5}
        step={0.1}
        show={text.percent}
        onChange={(chosen) => changeSettings({ interfaceSize: Math.round(chosen * 10) / 10 })}
      />
      <Row name={text.booksFolder} value={booksFolder} help={text.booksFolderHelp}>
        <Button onClick={() => void window.settings.chooseBooksFolder()}>{text.change}</Button>
      </Row>
    </>
  )
}

function Editing() {
  const settings = useSettings()
  const { nudge, showGuides, snapToGuides, snapToObjects, snapToGrid } = settings
  const [typed, setTyped] = useState(String(nudge))
  return (
    <>
      <Switch
        label={text.showGuides}
        checked={showGuides}
        onChange={(on) => changeSettings({ showGuides: on })}
      />
      <Switch
        label={text.snapToGuides}
        checked={snapToGuides}
        onChange={(on) => changeSettings({ snapToGuides: on })}
      />
      <Switch
        label={text.snapToObjects}
        checked={snapToObjects}
        onChange={(on) => changeSettings({ snapToObjects: on })}
      />
      <Switch
        label={text.snapToGrid}
        checked={snapToGrid}
        onChange={(on) => changeSettings({ snapToGrid: on })}
      />
      <Field
        label={text.nudge}
        help={text.nudgeHelp}
        type="number"
        min={0.1}
        max={100}
        step={0.1}
        value={typed}
        onChange={({ target }) => {
          setTyped(target.value)
          if (target.value && target.validity.valid) changeSettings({ nudge: target.valueAsNumber })
        }}
        onBlur={() => setTyped(String(nudge))}
      />
      {entries(text.tidying).map(([key, label]) => (
        <Switch
          key={key}
          label={label}
          checked={settings[key] ?? true}
          onChange={(on) => changeSettings({ [key]: on })}
        />
      ))}
    </>
  )
}

function Photos() {
  const { autoEnhance, skipDuplicates } = useSettings()
  return (
    <>
      <Switch
        label={text.autoEnhance}
        checked={autoEnhance}
        onChange={(on) => changeSettings({ autoEnhance: on })}
      />
      <Switch
        label={text.skipDuplicates}
        help={text.skipDuplicatesHelp}
        checked={skipDuplicates}
        onChange={(on) => changeSettings({ skipDuplicates: on })}
      />
    </>
  )
}

function Color() {
  const { colorProfile } = useSettings()
  const [refused, setRefused] = useState(false)
  return (
    <Row name={text.colorProfile} value={colorProfile ?? text.builtIn} help={text.colorProfileHelp}>
      <Button
        onClick={() =>
          void window.settings.chooseColorProfile().then((isUsed) => setRefused(!isUsed))
        }
      >
        {text.change}
      </Button>
      {colorProfile && (
        <Button onClick={() => void window.settings.resetColorProfile()}>
          {text.backToBuiltIn}
        </Button>
      )}
      {refused && <Banner kind="bad" message={text.wrongProfile} />}
    </Row>
  )
}

function Storage() {
  const { cacheLimit } = useSettings()
  const [size, setSize] = useState<number | null>(null)
  const measure = useCallback(() => window.settings.cacheSize().then(setSize), [])
  useEffect(() => void measure(), [measure])
  return (
    <>
      <Slider
        label={text.cacheLimit}
        value={cacheLimit}
        min={1}
        max={20}
        step={1}
        show={text.gigabytes}
        onChange={(chosen) => changeSettings({ cacheLimit: chosen })}
      />
      <Row
        name={text.clearCache}
        help={text.cacheLimitHelp}
        {...(size !== null && { value: text.cacheSize(size) })}
      >
        <Button onClick={() => void window.settings.clearCache().then(measure)}>
          {text.clearCache}
        </Button>
      </Row>
    </>
  )
}

function Privacy() {
  const { offline } = useSettings()
  return (
    <>
      <Switch
        label={text.offline}
        help={text.offlineHelp}
        checked={offline}
        onChange={(on) => changeSettings({ offline: on })}
      />
      <p>{text.privacy}</p>
    </>
  )
}

function AboutApp() {
  const [about, setAbout] = useState<About | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => void window.settings.about().then(setAbout), [])
  return (
    <>
      {about && (
        <p>
          {text.version(about.version)}
          <br />
          {text.built(about.built)}
        </p>
      )}
      <div className="settings-buttons">
        <Button onClick={() => void window.settings.openLicenses()}>{text.openLicenses}</Button>
        <Button onClick={() => void window.settings.openLogs()}>{text.openLogs}</Button>
        <Button onClick={() => void window.settings.copyDiagnostics().then(() => setCopied(true))}>
          {text.copyDiagnostics}
        </Button>
      </div>
      {copied && <Banner kind="good" message={text.copied} />}
    </>
  )
}

const contents: Record<SectionId, () => ReactNode> = {
  general: General,
  editing: Editing,
  photos: Photos,
  google: GoogleSettings,
  color: Color,
  ai: AiSettings,
  storage: Storage,
  privacy: Privacy,
  about: AboutApp,
}

export function Settings() {
  const [chosen, setChosen] = useState<SectionId>('general')
  const Section = contents[chosen]
  return (
    <>
      <header className="settings-top">
        <a href="#home" className="settings-back">
          <ArrowLeft aria-hidden className="icon" />
          {text.home}
        </a>
        <h1>{text.settings}</h1>
      </header>
      <div className="settings">
        <nav aria-label={text.settings}>
          {entries(text.sections).map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-current={id === chosen ? 'page' : undefined}
              onClick={() => setChosen(id)}
            >
              {name}
            </button>
          ))}
        </nav>
        <main>
          <h2>{text.sections[chosen]}</h2>
          <Section />
        </main>
      </div>
    </>
  )
}
