import { api, UnauthorizedError, channel } from './client'
import { studioOrigin } from './studio-origin'

// Keep session credentials on Hoprift. Only the Studio parent gets a profile.
if (parent !== window) {
    let revision = 0
    async function sendProfile() {
        const request = ++revision
        let message
        try {
            const { name, code, plan, credits } = await api<{
                name:string, code:string, plan:string, credits:number
            }>('/api/me')
            let legacy = null
            try { legacy = localStorage.getItem('hoprift.studio.v1.' + code) } catch { /* optional */ }
            message = { profile:{ name, code, plan, credits }, legacy }
        } catch (error) {
            message = error instanceof UnauthorizedError ? { profile:null } : { error:true }
        }
        if (request === revision) parent.postMessage({ type:'hoprift.profile', ...message }, studioOrigin)
    }
    window.addEventListener('message', event => {
        if (event.origin === studioOrigin && event.source === parent && event.data === 'hoprift.profile')
            void sendProfile()
    })
    channel?.addEventListener('message', sendProfile)
}
