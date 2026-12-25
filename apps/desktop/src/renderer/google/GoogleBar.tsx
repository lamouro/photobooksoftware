import { X } from 'lucide-react'
import { changeSettings } from '../settings.ts'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import { Message } from '../ui/Messages.tsx'
import { GoogleSettings } from './GoogleSettings.tsx'
import type { Google } from './useGoogle.ts'
import { useGoogleState } from './useGoogleState.ts'
import { words } from './words.ts'

function SetUp({ google }: { google: Google }) {
  const state = useGoogleState()
  const close = () => {
    void window.google.cancel()
    google.setUp(false)
  }
  return (
    <Dialog
      title={words.title}
      wide
      onClose={close}
      actions={
        <>
          <Button onClick={close}>{text.close}</Button>
          <Button
            kind="primary"
            disabled={!state?.isSignedIn}
            onClick={() => {
              google.setUp(false)
              void google.add()
            }}
          >
            {words.choosePhotos}
          </Button>
        </>
      }
    >
      <GoogleSettings />
    </Dialog>
  )
}

export function GoogleBar({ google }: { google: Google }) {
  const { stage, problem, isSettingUp, add, setUp, dismiss } = google

  async function goOn(): Promise<void> {
    if (problem === 'noKey' || problem === 'wrongKey') setUp(true)
    else if (problem === 'apiOff') await window.google.openPage('api')
    else {
      if (problem === 'offline') changeSettings({ offline: false })
      await add()
    }
  }

  return (
    <>
      {(stage === 'signIn' || stage === 'choose') && (
        <Message kind="info" message={words.stages[stage]}>
          <Button onClick={() => void window.google.openAgain()}>{words.openAgain}</Button>
          <Button onClick={() => void window.google.cancel()}>{text.cancel}</Button>
        </Message>
      )}
      {problem && !stage && (
        <Message kind="warn" message={words.problems[problem].message}>
          <Button onClick={() => void goOn()}>{words.problems[problem].button}</Button>
          <IconButton icon={X} label={text.close} onClick={dismiss} />
        </Message>
      )}
      {isSettingUp && <SetUp google={google} />}
    </>
  )
}
