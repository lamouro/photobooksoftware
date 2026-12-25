import { Ellipsis, Folder, Plus } from 'lucide-react'
import { type DragEvent, useState } from 'react'
import { type Album, type Editor, type Id, newId } from '@photobook/core'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Field.tsx'
import { Flyout } from '../ui/Flyout.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import { Menu } from '../ui/Menu.tsx'
import { draggedPhotos, hasPhotos } from './dragging.ts'

type Props = {
  albums: Album[]
  total: number
  chosen: Id | null
  readOnly: boolean
  editor: Editor
  onChoose: (id: Id | null) => void
}

export function addToAlbum(editor: Editor, albumId: Id, photoIds: Id[]): void {
  const { albums } = editor.state().history.book
  editor.edit([
    {
      type: 'changeBook',
      values: {
        albums: albums.map((album) =>
          album.id === albumId
            ? { ...album, photoIds: [...new Set([...album.photoIds, ...photoIds])] }
            : album,
        ),
      },
    },
  ])
}

export function Albums({ albums, total, chosen, readOnly, editor, onChoose }: Props) {
  const [naming, setNaming] = useState<Album | 'new' | null>(null)
  const [name, setName] = useState('')
  const [over, setOver] = useState<Id | null>(null)
  const change = (next: Album[]) => editor.edit([{ type: 'changeBook', values: { albums: next } }])
  const stop = () => setNaming(null)
  const inUse = albums.find(({ id }) => id === chosen)

  function save(): void {
    if (!name.trim() || !naming) return
    if (naming === 'new') change([...albums, { id: newId(), name: name.trim(), photoIds: [] }])
    else
      change(
        albums.map((album) => (album.id === naming.id ? { ...album, name: name.trim() } : album)),
      )
    stop()
  }

  function move(index: number, to: number): void {
    const moved = albums[index]
    if (moved) change(albums.toSpliced(index, 1).toSpliced(to, 0, moved))
  }

  function ask(about: Album | 'new'): void {
    setName(about === 'new' ? '' : about.name)
    setNaming(about)
  }

  const dropping = (id: Id) => ({
    onDragOver: (event: DragEvent) => {
      if (readOnly || !hasPhotos(event)) return
      event.preventDefault()
      setOver(id)
    },
    onDragLeave: () => setOver(null),
    onDrop: (event: DragEvent) => {
      setOver(null)
      const photoIds = draggedPhotos(event)
      if (!readOnly && photoIds.length) addToAlbum(editor, id, photoIds)
    },
  })

  return (
    <>
      <Flyout
        icon={Folder}
        label={inUse ? text.inAlbum(inUse.name) : text.albums}
        words={inUse?.name ?? text.albums}
        isOn={chosen !== null}
        opensOnDrag
      >
        <ul className="albums" aria-label={text.albums}>
          <li className="album">
            <button
              type="button"
              className="album-choice"
              aria-current={chosen === null || undefined}
              onClick={() => onChoose(null)}
            >
              <span>{text.allPhotos}</span>
              <span>{total.toLocaleString('en')}</span>
            </button>
            {!readOnly && (
              <IconButton icon={Plus} label={text.newAlbum} onClick={() => ask('new')} />
            )}
          </li>
          {albums.map((album, index) => (
            <li
              key={album.id}
              className={album.id === over ? 'album album-over' : 'album'}
              {...dropping(album.id)}
            >
              <button
                type="button"
                className="album-choice"
                aria-current={album.id === chosen || undefined}
                onClick={() => onChoose(album.id)}
              >
                <span>{album.name}</span>
                <span>{album.photoIds.length.toLocaleString('en')}</span>
              </button>
              {!readOnly && (
                <Menu
                  icon={Ellipsis}
                  label={text.moreFor(album.name)}
                  items={[
                    { name: text.renameAlbum, onChoose: () => ask(album) },
                    {
                      name: text.moveUp,
                      disabled: index === 0,
                      onChoose: () => move(index, index - 1),
                    },
                    {
                      name: text.moveDown,
                      disabled: index === albums.length - 1,
                      onChoose: () => move(index, index + 1),
                    },
                    {
                      name: text.deleteAlbum,
                      onChoose: () => {
                        if (album.id === chosen) onChoose(null)
                        change(albums.filter((other) => other !== album))
                      },
                    },
                  ]}
                />
              )}
            </li>
          ))}
        </ul>
      </Flyout>
      {naming && (
        <Dialog
          title={naming === 'new' ? text.newAlbum : text.renameAlbum}
          onClose={stop}
          actions={
            <>
              <Button onClick={stop}>{text.cancel}</Button>
              <Button kind="primary" disabled={!name.trim()} onClick={save}>
                {naming === 'new' ? text.createAlbum : text.rename}
              </Button>
            </>
          }
        >
          <Field
            label={text.albumName}
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') save()
            }}
          />
        </Dialog>
      )}
    </>
  )
}
