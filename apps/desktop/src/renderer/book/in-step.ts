import { applyCommands, type Command, type Editor } from '@photobook/core'
import { keepInStep } from '@photobook/layouts'
import { areFontsReady, fonts } from '../fonts.ts'

export function inStep(editor: Editor): Editor {
  const followed = (commands: Command[]): Command[] => {
    const next = applyCommands(editor.state().history.book, commands)
    const isFollowing = Object.values(next.stories).some(({ addsPages }) => addsPages)
    return isFollowing && areFontsReady(next) ? [...commands, ...keepInStep(next, fonts)] : commands
  }
  return {
    ...editor,
    edit: (commands, options) => editor.edit(followed(commands), options),
  }
}
