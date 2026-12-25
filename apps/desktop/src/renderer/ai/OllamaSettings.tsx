import { useCallback, useEffect, useState } from 'react'
import type { Problem } from '@photobook/ai'
import type { AiState } from '../../shared/ai.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Select } from '../ui/Select.tsx'
import { localWords, ollamaWords, words } from './words.ts'

type Props = { state: AiState; blocked: string | null }

export function OllamaSettings({ state, blocked }: Props) {
  const { localModel = '' } = state
  const [found, setFound] = useState<string[] | Problem | null>(null)
  const [tested, setTested] = useState<Problem | 'works' | 'testing' | null>(null)
  const read = useCallback(() => void window.ai.localModels().then(setFound), [])
  useEffect(read, [read, blocked])

  function look(): void {
    setFound(null)
    setTested(null)
    read()
  }

  async function test(): Promise<void> {
    setTested('testing')
    setTested((await window.ai.test()) ?? 'works')
  }

  const models = Array.isArray(found) ? found : []
  const isHere = models.includes(localModel)
  return (
    <>
      <p>{ollamaWords.about}</p>
      <section className="ai-group" aria-label={ollamaWords.model}>
        {models.length > 0 && (
          <Select
            label={ollamaWords.model}
            value={isHere ? localModel : ''}
            options={[
              ...(isHere ? [] : [['', ollamaWords.choose] as const]),
              ...models.map((name) => [name, name] as const),
            ]}
            onChange={(chosen) => {
              setTested(null)
              void window.ai.change({ localModel: chosen })
            }}
          />
        )}
        {!found && <p role="status">{ollamaWords.looking}</p>}
        {Array.isArray(found) && !found.length && <Banner kind="info" message={ollamaWords.none} />}
        {typeof found === 'string' && <Banner kind="warn" message={localWords.problem(found)} />}
        <p className="ai-help">{ollamaWords.only}</p>
        <div className="ai-row">
          <Button
            kind={isHere ? 'primary' : 'plain'}
            disabled={!isHere || tested === 'testing'}
            onClick={() => void test()}
          >
            {tested === 'testing' ? words.testing : words.testKey}
          </Button>
          <Button disabled={!found || Boolean(blocked)} onClick={look}>
            {ollamaWords.look}
          </Button>
          <Button onClick={() => void window.ai.openPage('ollama')}>{ollamaWords.get}</Button>
        </div>
        {tested === 'works' && <Banner kind="good" message={words.works} />}
        {tested && tested !== 'works' && tested !== 'testing' && (
          <Banner kind="bad" message={localWords.problem(tested)} />
        )}
      </section>
    </>
  )
}
