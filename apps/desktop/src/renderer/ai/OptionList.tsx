import { TriangleAlert } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import type { Id } from '@photobook/core'
import type { Option } from '@photobook/ai'
import { Button } from '../ui/Button.tsx'
import { words } from './words.ts'

export type OptionItem = { id: Id; name: string; picture: string | null; options: Option[] }
type Choice = { option: number; typed: string | null }
type Props = {
  items: OptionItem[]
  readOnly: boolean
  onAccept: (chosen: Map<Id, string>, typed: Set<Id>) => void
}

const firstChoice: Choice = { option: 0, typed: null }

export const CheckMark = () => (
  <span className="ai-check" title={words.checkHelp}>
    <TriangleAlert aria-hidden className="icon" />
    {words.check}
  </span>
)

export const Item = ({
  name,
  picture,
  children,
}: Pick<OptionItem, 'name' | 'picture'> & { children: ReactNode }) => (
  <li aria-label={name}>
    <h3>{name}</h3>
    {picture && <img className="ai-photo" src={picture} alt="" />}
    {children}
  </li>
)

export function OptionList({ items, readOnly, onAccept }: Props) {
  const group = useId()
  const [choices, setChoices] = useState<Record<Id, Choice>>({})
  const [finished, setFinished] = useState<ReadonlySet<Id>>(new Set())
  const left = items.filter(({ id }) => !finished.has(id))

  const choiceOf = (id: Id): Choice => choices[id] ?? firstChoice
  const textOf = ({ id, options }: OptionItem): string => {
    const { option, typed } = choiceOf(id)
    return (typed ?? options[option]?.text ?? '').trim()
  }
  const change = (id: Id, choice: Choice) => setChoices((old) => ({ ...old, [id]: choice }))
  const finish = (done: OptionItem[]) =>
    setFinished((old) => new Set([...old, ...done.map(({ id }) => id)]))

  function accept(chosen: OptionItem[]): void {
    onAccept(
      new Map(chosen.map((item) => [item.id, textOf(item)])),
      new Set(chosen.map(({ id }) => id).filter((id) => choiceOf(id).typed !== null)),
    )
    finish(chosen)
  }

  if (!left.length) return null
  return (
    <>
      {left.length > 1 && (
        <Button kind="primary" disabled={readOnly} onClick={() => accept(left)}>
          {words.acceptAll(left.length)}
        </Button>
      )}
      <ul className="ai-list">
        {left.map((item) => {
          const { id, name, picture, options } = item
          const { option, typed } = choiceOf(id)
          return (
            <Item key={id} name={name} picture={picture}>
              {typed === null ? (
                <fieldset aria-label={name}>
                  {options.map(({ text, check }, index) => (
                    <label key={index} className="ai-option">
                      <input
                        type="radio"
                        name={`${group}-${id}`}
                        checked={index === option}
                        onChange={() => change(id, { option: index, typed: null })}
                      />
                      <span>
                        {text} {check && <CheckMark />}
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <textarea
                  className="control ai-area"
                  aria-label={words.edit}
                  maxLength={1000}
                  value={typed}
                  onChange={({ target }) => change(id, { option, typed: target.value })}
                />
              )}
              <div className="ai-row">
                <Button disabled={readOnly} onClick={() => accept([item])}>
                  {words.accept}
                </Button>
                {typed === null && (
                  <Button kind="quiet" onClick={() => change(id, { option, typed: textOf(item) })}>
                    {words.edit}
                  </Button>
                )}
                <Button kind="quiet" onClick={() => finish([item])}>
                  {words.skip}
                </Button>
              </div>
            </Item>
          )
        })}
      </ul>
    </>
  )
}
