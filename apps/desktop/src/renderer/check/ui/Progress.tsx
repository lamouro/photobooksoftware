import './Progress.css'

type Props = { label: string; done: number; total: number }

export function Progress({ label, done, total }: Props) {
  return (
    <progress className="progress" aria-label={label} {...(total && { value: done, max: total })} />
  )
}
