import { accountProfile, accountResponse, channel, forgetToken, UnauthorizedError } from '../lib/client.ts'
import { studioOrigin } from '../features/studio/studio-origin.ts'
import { studioRequest } from '../features/studio/studio-request.ts'

type Profile = {name:string, code:string, plan:string, credits:number}

if (parent !== window && location.search === '?studio-social') {
    // Separate from the project bridge. No credentials or media cross into the game.
    let mounted=false
    window.addEventListener('message',async event=>{
        if(mounted||event.source!==parent||event.origin!==studioOrigin||event.data!=='studio.social')return
        mounted=true
        try{
            const {code}=await accountProfile<Profile>()
            const {mount}=await import('./studio-social.tsx')
            mount(code)
            channel?.addEventListener('message',()=>location.reload())
        }catch{document.body.textContent='Social unavailable. Sign in again.'}
    })
} else if (parent !== window) {
    let revision = 0
    let session: {code:string, controller:AbortController} | undefined
    let unavailable = 401

    function invalidate() {
        session?.controller.abort()
        session = undefined
        unavailable = 401
    }
    async function sendProfile() {
        const request = ++revision
        let message
        try {
            const { name, code, plan, credits } = await accountProfile<Profile>()
            if (request !== revision) return
            if (session?.code !== code) {
                invalidate()
                session = {code, controller:new AbortController()}
            }
            let legacy = null
            try { legacy = localStorage.getItem('hoprift.studio.v1.' + code) } catch { /* optional */ }
            message = { profile:{ name, code, plan, credits }, legacy }
        } catch (error) {
            if (request !== revision) return
            invalidate()
            if (!(error instanceof UnauthorizedError)) unavailable = 0
            message = unavailable === 401 ? { profile:null } : { error:true }
        }
        parent.postMessage({ type:'hoprift.profile', studioApi:1, ...message }, studioOrigin)
    }

    async function dispatch(value:unknown) {
        const request = studioRequest(value)
        if (!request) return
        const {requestId, operation, result} = request
        const current = session
        let status = operation ? unavailable : 400
        let data:unknown = null
        if (operation && current) {
            const {path, method, body} = operation
            try {
                const response = await accountResponse(current.code, current.controller.signal, path, method, body)
                status = response.status
                if (response.ok) {
                    const json = await response.json()
                    if (Object.hasOwn(json, result)) data = {[result]:json[result]}
                    else status = 502
                }
            } catch (error) {
                status = error instanceof UnauthorizedError ? 401 : 0
            }
            if (session !== current) return
            if (status === 401) {
                ++revision
                forgetToken()
                invalidate()
            }
        }
        parent.postMessage({type:'hoprift.studio.response', requestId, status, data}, studioOrigin)
    }

    window.addEventListener('message', event => {
        if (event.origin !== studioOrigin || event.source !== parent) return
        if (event.data === 'hoprift.profile') void sendProfile()
        else void dispatch(event.data)
    })
    channel?.addEventListener('message', () => {
        invalidate()
        void sendProfile()
    })
}
