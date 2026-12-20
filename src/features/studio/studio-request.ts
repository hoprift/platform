type Fields = Record<string, unknown>
type Project = Fields & { id:string, version?:number, definition?:Fields }
type Write = {requestId:string, baseVersion:number}
type Operation =
    | {method:'GET', path:string, body?:undefined}
    | {method:'DELETE', path:string, body?:undefined}
    | {method:'PUT', path:string, body:{baseVersion:number, published:boolean}}
    | {method:'PUT', path:string, body:Write & {project:Project}}
    | {method:'POST', path:string, body:{requestId:string, project:Project} |
        (Write & {newId:string}) | (Write & {version:number})}

const root = '/api/studio/projects'
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
function record(value:unknown): value is Fields {
    return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
}
function only(value:Fields, ...keys:string[]) {
    return Object.keys(value).every(key => keys.includes(key))
}
function identifier(value:unknown): value is string {
    return typeof value === 'string' && !!value.trim() && value !== '.' && value !== '..' &&
        !/[\/\\\x00-\x1f\x7f-\x9f\uD800-\uDFFF]/u.test(value) &&
        new TextEncoder().encode(value).length <= 512
}
function version(value:unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}
// Structured clone also accepts cycles, maps, typed arrays and non-finite numbers.
function serializable(project:Fields) {
    // Bound expansion of shared subtrees before JSON.stringify (API body limit).
    let remaining = 8 * 1024 * 1024
    function visit(value:unknown, depth:number):boolean {
        remaining -= typeof value === 'string' ? value.length + 2 : 1
        if (depth > 100 || remaining < 0) return false
        if (Array.isArray(value)) return value.length <= remaining && value.every(item => visit(item, depth + 1))
        if (record(value)) return Object.entries(value).every(([key,item]) => {
            remaining -= key.length + 3
            return item === undefined || visit(item, depth + 1)
        })
        return value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)
    }
    return visit(project,0)
}
function turns(value:unknown) {
    return Array.isArray(value) && value.every(t => record(t) && typeof t.prompt === 'string' &&
        typeof t.reply === 'string' && (t.images === undefined || (Array.isArray(t.images) &&
            t.images.every(image => typeof image === 'string' && image.startsWith('data:image/')))))
}
function isProject(p:unknown): p is Project {
    return record(p) && identifier(p.id) && typeof p.title === 'string' &&
        (p.playerMode === undefined || p.playerMode === 'singleplayer' || p.playerMode === 'multiplayer') &&
        (p.maxPlayers === undefined || (p.playerMode !== 'multiplayer' && p.maxPlayers === 1)) &&
        (p.mode === 'collect' || p.mode === 'dodge') &&
        (p.theme === 'Sunset' || p.theme === 'Ocean' || p.theme === 'Forest') &&
        (p.difficulty === 'Easy' || p.difficulty === 'Normal' || p.difficulty === 'Hard') &&
        Number.isFinite(p.updated) && Number.isFinite(p.runs) && Number.isFinite(p.best) &&
        (p.version === undefined || version(p.version)) &&
        (p.definition === undefined || record(p.definition)) &&
        (p.chat === undefined || turns(p.chat)) &&
        (p.threads === undefined || (Array.isArray(p.threads) && p.threads.every(thread =>
            record(thread) && typeof thread.id === 'string' && turns(thread.turns)))) &&
        (p.versions === undefined || Array.isArray(p.versions)) && serializable(p)
}

export function studioRequest(value:unknown) {
    if (!record(value) || value.type !== 'hoprift.studio.request' ||
        typeof value.requestId !== 'string' || !uuid.test(value.requestId)) return
    const {requestId, action, payload} = value
    const operation = only(value,'type','requestId','action','payload') && record(payload)
        ? route(requestId, action, payload) : undefined
    const result = action === 'gallery' ? 'games' : action === 'visibility' ? 'ok' : action === 'island' ? 'files' : action === 'list' ? 'projects' : action === 'versions' ? 'versions' :
        action === 'delete' ? 'ok' : 'project'
    return {requestId, operation, result}
}

function route(requestId:string, action:unknown, p:Fields): Operation | undefined {
    const {id, project, baseVersion, newId} = p
    if (action === 'gallery' && only(p)) return {method:'GET',path:'/api/studio/games'}
    if (action === 'list' && only(p)) return {method:'GET', path:root}
    if (action === 'create' && only(p,'project') && isProject(project) && project.playerMode !== undefined)
        return {method:'POST', path:root, body:{requestId, project:project.playerMode === 'singleplayer' ? {...project,maxPlayers:1} : project}}
    if (!identifier(id)) return
    const path = root + '/' + encodeURIComponent(id)
    if (action === 'island' && only(p,'id','hash') && typeof p.hash === 'string' && /^[a-f0-9]{64}$/.test(p.hash))
        return {method:'GET', path:path + '/islands/' + p.hash}
    if (action === 'get' && only(p,'id')) return {method:'GET', path}
    if (action === 'versions' && only(p,'id')) return {method:'GET', path:path + '/versions'}
    if (!version(baseVersion)) return
    if (action === 'visibility' && only(p,'id','baseVersion','published') && typeof p.published === 'boolean')
        return {method:'PUT',path:path + '/visibility',body:{baseVersion,published:p.published}}
    const write = {requestId, baseVersion}
    switch (action) {
        case 'update':
            if (only(p,'id','baseVersion','project') && isProject(project) && project.id === id)
                return {method:'PUT', path, body:{...write, project}}
            break
        case 'delete':
            if (only(p,'id','baseVersion'))
                return {method:'DELETE', path:path + '?baseVersion=' + baseVersion + '&requestId=' + requestId}
            break
        case 'duplicate':
            if (only(p,'id','baseVersion','newId') && identifier(newId) && newId !== id)
                return {method:'POST', path:path + '/duplicate', body:{...write, newId}}
            break
        case 'restore':
            if (only(p,'id','baseVersion','version') && version(p.version))
                return {method:'POST', path:path + '/restore', body:{...write, version:p.version}}
    }
}
