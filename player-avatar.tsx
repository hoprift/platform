const colors = ['gold', 'pink', 'mint', 'violet']

export function PlayerAvatar({ code }: { code: string }) {
    // The friend code is shared across devices and survives a player rename.
    let hash = 0
    for (const char of code) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0
    return (
        <i className="player-avatar" data-color={colors[hash % colors.length]} aria-hidden="true">
            <svg viewBox="0 0 52 50"><use href="#bunny" /></svg>
        </i>
    )
}
