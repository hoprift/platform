interface Window {
    hopriftStorage: Pick<Storage, 'getItem' | 'setItem'> & { flush(): Promise<boolean> }
    hopriftGame: { progress(): Promise<{ state: Record<string, unknown> }> }
}
