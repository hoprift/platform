import { useState } from 'react'
import { Cover } from './Cover'
import type { GameConfig } from './model'
import './editor.css'

type Props = {
    initial?: GameConfig
    onSave: (config: GameConfig) => void
    onCancel: () => void
}

const defaults: GameConfig = { title: '', mode: 'collect', difficulty: 'Normal', theme: 'Sunset' }

function Choices<T extends string>({ label, options, value, onChange }: {
    label: string
    options: T[]
    value: T
    onChange: (choice: T) => void
}) {
    return <fieldset>
        <legend>{label}</legend>
        <div className="editor-options">
            {options.map(option => <label key={option}>
                <input type="radio" name={label} value={option} checked={value === option}
                    onChange={() => onChange(option)} />
                <span>
                    {label === 'Theme' && <i aria-hidden="true" data-theme={option} />}
                    {option === 'collect' && <svg aria-hidden="true" viewBox="0 0 24 24">
                        <path d="m12 2 3 6.5 7 1-5 5 1 7-6-3.4-6 3.4 1-7-5-5 7-1Z" />
                    </svg>}
                    {option === 'dodge' && <svg aria-hidden="true" viewBox="0 0 24 24">
                        <path d="M14 2 4 14h7l-1 8 10-12h-7Z" />
                    </svg>}
                    {option[0].toUpperCase() + option.slice(1)}
                </span>
            </label>)}
        </div>
    </fieldset>
}

export function Editor({ initial, onSave, onCancel }: Props) {
    const [config, setConfig] = useState(initial ?? defaults)
    const { title, mode, difficulty, theme } = config

    return <form className="game-editor" onSubmit={event => {
        event.preventDefault()
        if (title.trim()) onSave({ title: title.trim(), mode, difficulty, theme })
    }}>
        <h1>{initial ? 'Edit game' : 'New game'}</h1>
        <div className="editor-layout">
            <div className="editor-settings">
                <label>Game title
                    <input type="text" required maxLength={48} pattern=".*\S.*"
                        title="Enter a game title." placeholder="Name your game"
                        value={title} onChange={event => setConfig({ ...config, title: event.target.value })} />
                </label>
                <Choices<GameConfig['mode']> label="Game mode" value={mode} options={['collect', 'dodge']}
                    onChange={mode => setConfig({ ...config, mode })} />
                <Choices<GameConfig['difficulty']> label="Difficulty" value={difficulty} options={['Easy', 'Normal', 'Hard']}
                    onChange={difficulty => setConfig({ ...config, difficulty })} />
                <Choices<GameConfig['theme']> label="Theme" value={theme} options={['Sunset', 'Ocean', 'Forest']}
                    onChange={theme => setConfig({ ...config, theme })} />
            </div>
            <div>
                <div className="editor-preview">
                    <div className="editor-cover"><Cover theme={theme} mode={mode} /></div>
                    <div className="editor-caption">
                        <small>Cover preview</small>
                        <h2>{title.trim() || 'Untitled game'}</h2>
                        <p>{mode === 'collect' ? 'Catch as many stars as you can in 30 seconds.' : 'Dodge falling spikes for 30 seconds. Each hit costs two points.'}</p>
                    </div>
                </div>
                <div className="editor-actions">
                    <button type="button" onClick={onCancel}>Cancel</button>
                    <button type="submit">{initial ? 'Save changes' : 'Create game'}</button>
                </div>
            </div>
        </div>
    </form>
}
