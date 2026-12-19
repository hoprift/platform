interface Window {
    kernParty: { status(): { mode: string; lastTick: number; ack: number; distance: number } }
    hopriftStorage: Pick<Storage, 'getItem' | 'setItem'> & { flush(): Promise<boolean> }
    hopriftGame: { progress(): Promise<{ state: Record<string, unknown> }> }
}
