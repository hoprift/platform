import {createRoot} from 'react-dom/client'
import {Social} from '../../vendor/hoprift-sdk/social.tsx'
import {api,partyEvents} from '../lib/client.ts'

export function mount(code:string){
    const root=document.body.appendChild(document.createElement('main'))
    createRoot(root).render(<Social api={api} events={partyEvents} code={code}/>)
}
