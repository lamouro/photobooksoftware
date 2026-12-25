import { useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Field } from '../../ui/Field.tsx'
import { text } from './text.ts'

type Props = {
  title: string
  first: string
  onSave: (name: string) => void
  onClose: () => void
}

export function NameDialog({ title, first, onSave, onClose }: Props) {
  const [name, setName] = useState(first)
  const save = () => {
    onSave(name.trim() || first)
    onClose()
  }
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          <Button kind="primary" onClick={save}>
            {text.save}
          </Button>
        </>
      }
    >
      <Field
        label={text.name}
        value={name}
        maxLength={100}
        onChange={({ target }) => setName(target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save()
        }}
      />
    </Dialog>
  )
}
