import { shortcuts } from './shortcuts.ts'
import './help.css'

export const ShortcutList = () => (
  <div className="shortcuts" role="region" aria-label="Shortcuts" tabIndex={0}>
    {Object.entries(shortcuts).map(([name, rows]) => (
      <section key={name} aria-label={name}>
        <h3>{name}</h3>
        <dl>
          {rows.map(({ keys, does }) => (
            <div key={keys}>
              <dt>{does}</dt>
              <dd>
                <kbd>{keys}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ))}
  </div>
)
