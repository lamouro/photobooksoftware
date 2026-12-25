import { useState } from 'react'
import {
  type ModelId,
  models,
  modelIds,
  pricesRead,
  type Problem,
  usualPickModel,
} from '@photobook/ai'
import type { AiService, AiState, PastedKey } from '../../shared/ai.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import { Switch } from '../ui/Switch.tsx'
import './ai.css'
import { OllamaSettings } from './OllamaSettings.tsx'
import { useAi } from './useAi.ts'
import { words } from './words.ts'

const usualLimit = 5
const choices = modelIds.map((id) => {
  const [{ input, output }] = models[id].prices
  return [id, words.modelPrice(models[id].name, input, output)] as const
})

function ClaudeSettings({ state, blocked }: { state: AiState; blocked: string | null }) {
  const [pasted, setPasted] = useState<PastedKey | null>(null)
  const [tested, setTested] = useState<Problem | 'works' | 'testing' | null>(null)
  const [usable, setUsable] = useState<ModelId[] | null>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const { keyEnd, model, limit, spentThisMonth } = state

  function forget(): void {
    setPasted(null)
    setTested(null)
    setUsable(null)
  }

  async function test(): Promise<void> {
    forget()
    setTested('testing')
    const problem = await window.ai.test()
    setTested(problem ?? 'works')
    if (problem === 'noModel' || problem === 'notAllowed') setUsable(await window.ai.models())
  }

  return (
    <>
      <p>{words.keyNote}</p>
      <section className="ai-group" aria-label={words.key}>
        <h3>{words.key}</h3>
        <p>{keyEnd ? words.keyShown(keyEnd) : words.noKey}</p>
        <p className="ai-help">{words.keyHelp}</p>
        <div className="ai-row">
          <Button
            kind={keyEnd ? 'plain' : 'primary'}
            onClick={() => {
              forget()
              void window.ai.pasteKey().then(setPasted)
            }}
          >
            {keyEnd ? words.replaceKey : words.pasteKey}
          </Button>
          {keyEnd ? (
            <>
              <Button
                disabled={Boolean(blocked) || tested === 'testing'}
                onClick={() => void test()}
              >
                {tested === 'testing' ? words.testing : words.testKey}
              </Button>
              <Button
                onClick={() => {
                  forget()
                  void window.ai.removeKey()
                }}
              >
                {words.removeKey}
              </Button>
            </>
          ) : (
            <Button onClick={() => void window.ai.openPage('keys')}>{words.getKey}</Button>
          )}
        </div>
        {blocked && <Banner kind="info" message={blocked} />}
        {pasted && (
          <Banner kind={pasted === 'stored' ? 'good' : 'bad'} message={words.pasted[pasted]} />
        )}
        {tested === 'works' && <Banner kind="good" message={words.works} />}
        {tested && tested !== 'works' && tested !== 'testing' && (
          <Banner kind="bad" message={words.problem(tested)}>
            {tested === 'noCredit' && (
              <Button onClick={() => void window.ai.openPage('billing')}>{words.billing}</Button>
            )}
          </Banner>
        )}
        {usable && <p>{words.usable(usable.map((id) => models[id].name))}</p>}
      </section>
      <section className="ai-group" aria-label={words.model}>
        <Select
          label={words.model}
          value={model}
          options={choices}
          onChange={(chosen) => {
            setTested(null)
            void window.ai.change({ model: chosen })
          }}
        />
        <Select
          label={words.pickModel}
          value={state.pickModel ?? usualPickModel}
          options={choices}
          onChange={(chosen) => void window.ai.change({ pickModel: chosen })}
        />
        <p className="ai-help">{words.priceNote(pricesRead)}</p>
        <p>{words.keyRetention}</p>
      </section>
      <Switch
        label={words.hasLimit}
        checked={limit !== null}
        onChange={(on) => void window.ai.change({ limit: on ? usualLimit : null })}
      />
      {limit !== null && (
        <Field
          label={words.limit}
          help={words.limitHelp}
          type="number"
          min={0}
          max={10_000}
          step="any"
          value={typed ?? String(limit)}
          onChange={({ target }) => {
            setTyped(target.value)
            if (target.value && target.validity.valid) {
              void window.ai.change({ limit: target.valueAsNumber })
            }
          }}
          onBlur={() => setTyped(null)}
        />
      )}
      <p>{words.spentMonth(spentThisMonth)}</p>
    </>
  )
}

export function AiSettings() {
  const { state, blocked } = useAi(null)
  if (!state) return null
  const { service = 'claude' } = state
  return (
    <div className="ai-settings">
      <Select
        label={words.service}
        value={service}
        options={Object.entries(words.services) as [AiService, string][]}
        onChange={(chosen) => void window.ai.change({ service: chosen })}
      />
      {service === 'ollama' ? (
        <OllamaSettings state={state} blocked={blocked} />
      ) : (
        <ClaudeSettings state={state} blocked={blocked} />
      )}
    </div>
  )
}
