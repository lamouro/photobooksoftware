import type { ReactNode } from 'react'
import { Quoted } from './Quoted.tsx'
import './Steps.css'

export type Step = {
  title: string
  help: string
  picture: { title: string; lines: string[]; button?: string }
  action?: ReactNode
}

export const Steps = ({ steps }: { steps: Step[] }) => (
  <ol className="steps">
    {steps.map(({ title, help, picture, action }) => (
      <li key={title}>
        <div className="step">
          <h3>{title}</h3>
          <p>
            <Quoted>{help}</Quoted>
          </p>
          {action}
        </div>
        <div className="step-picture" aria-hidden>
          <b>{picture.title}</b>
          {picture.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
          {picture.button && <i>{picture.button}</i>}
        </div>
      </li>
    ))}
  </ol>
)
