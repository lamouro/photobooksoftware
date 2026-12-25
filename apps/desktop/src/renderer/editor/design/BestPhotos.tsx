import { type ModelId, models, usualPickModel } from '@photobook/ai'
import { useId } from 'react'
import { summary } from '../../ai/words.ts'
import { Banner } from '../../ui/Banner.tsx'
import { Button } from '../../ui/Button.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { text } from './draft-text.ts'
import type { Best, Picking } from './usePick.ts'

const familyOf = (model: ModelId) => models[model].name.replace(/ [\d.]+$/, '')

type Props = { pick: Picking; skipPoor: boolean; onSetUp: () => void }

export function BestPhotos({ pick, skipPoor, onSetUp }: Props) {
  const { best, keep, usable, state, blocked, isLocal, words, estimate, needsAsking } = pick
  const group = useId()
  const name = isLocal ? text.localModel : familyOf(state?.pickModel ?? usualPickModel)
  const choices: [Best, string, string][] = [
    ['all', text.allIn, skipPoor ? text.allButPoorHelp : text.allInHelp],
    ['pc', text.pickHere, text.pickHereHelp],
    ['ai', text.pickWith(name), isLocal ? text.pickLocalHelp : text.pickWithHelp],
  ]
  const { limit = null, spentOnBook = 0 } = state ?? {}
  return (
    <div className="sort-group">
      <div className="sort-best" role="radiogroup" aria-label={text.best}>
        {choices.map(([key, title, help]) => (
          <label key={key} className="design-card">
            <input
              type="radio"
              name={group}
              checked={best === key}
              onChange={() => pick.setBest(key)}
            />
            <strong>{title}</strong>
            <span>{help}</span>
          </label>
        ))}
      </div>
      {best !== 'all' && usable > 0 && (
        <Slider
          label={text.keep}
          min={1}
          max={usable}
          step={1}
          value={keep}
          show={(value) => text.keepOf(value, usable)}
          onChange={pick.setWanted}
        />
      )}
      {best === 'ai' && state && !state.isReady && (
        <div className="ai-row">
          <Button kind="quiet" onClick={onSetUp}>
            {isLocal ? words.openSetUp : words.addKey}
          </Button>
          <span className="ai-help">{isLocal ? text.needsModel : text.needsKey}</span>
        </div>
      )}
      {best === 'ai' && state?.isReady && (
        <>
          {blocked && <Banner kind="info" message={blocked} />}
          <div className="ai-row">
            <span className="ai-help" role="status">
              {!needsAsking
                ? text.allScored
                : estimate && summary({ kind: 'pick', photoIds: [] }, estimate, isLocal)}
            </span>
            <Button kind="quiet" onClick={onSetUp}>
              {words.openSetUp}
            </Button>
          </div>
          {limit !== null && estimate && spentOnBook + estimate.cost > limit && (
            <Banner kind="warn" message={words.passesLimit(limit)} />
          )}
        </>
      )}
    </div>
  )
}
