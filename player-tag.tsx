export function PlayerTag({ initial }: { initial?: string }) {
    // Keep Brave's address autofill away from the player tag (brave/brave-browser#59759).
    return (
        <label>
            Player name
            <input
                name="playerTag"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                defaultValue={initial}
                placeholder="Your player name"
                required
                maxLength={24}
                pattern=".*\S.*"
            />
        </label>
    )
}

export function accountValues(data: FormData) {
    const { playerTag, ...values } = Object.fromEntries(data)
    return playerTag === undefined ? values : { ...values, name: playerTag }
}
