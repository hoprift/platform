export type GameConfig = {
    title: string
    mode: 'collect' | 'dodge'
    difficulty: 'Easy' | 'Normal' | 'Hard'
    theme: 'Sunset' | 'Ocean' | 'Forest'
}
export type Project = GameConfig & {
    id: string
    updated: number
    runs: number
    best: number
}
export type Profile = {code:string, name:string, credits:number, plan:string}

export async function profile(signal:AbortSignal):Promise<Profile | null> {
    const options = {signal, cache:'no-store' as const}
    const auth = await fetch('/api/auth/token',options)
    if (auth.status === 401) return null
    if (!auth.ok) throw Error()
    const {token} = await auth.json()
    if (!token) return null
    const response = await fetch('/api/me',{...options,headers:{Authorization:'Bearer ' + token}})
    if (response.status === 401) return null
    if (!response.ok) throw Error()
    const user = await response.json()
    if (!user.code || !Number.isFinite(user.credits)) throw Error()
    return user
}

export function readProjects(key:string):Project[] {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(list) || !list.every(p => p && typeof p.title === 'string' &&
        typeof p.id === 'string' && Number.isFinite(p.updated) && Number.isFinite(p.runs) &&
        Number.isFinite(p.best) && ['collect','dodge'].includes(p.mode) &&
        ['Easy','Normal','Hard'].includes(p.difficulty) && ['Sunset','Ocean','Forest'].includes(p.theme)))
        throw Error()
    return list
}
