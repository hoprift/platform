import { createRoot } from 'react-dom/client'
import './pricing.css'

const plans = [
    { name: 'Starter', art: 'console', price: 0, tokens: 100, description: 'Try your first game idea.' },
    { name: 'Creator', art: 'rocket', price: 12, tokens: 1500, description: 'Build and fine-tune new levels.' },
    { name: 'Studio', art: 'crown', price: 29, tokens: 5000, description: 'Experiment across multiple games.' },
]
const packs = [
    { tokens: 250, price: 3 },
    { tokens: 1000, price: 10 },
    { tokens: 2500, price: 22 },
]
const demoBalance = 80

function Tokens({ amount }: { amount: number }) {
    return <span className="tokens"><span className="loot coin" aria-hidden="true" />
        {amount.toLocaleString('en-US')} tokens</span>
}

function PlanCard({ plan }: { plan: typeof plans[number] }) {
    return <article className={'plan ' + plan.art}>
        <span className="loot" aria-hidden="true" />
        <h3>{plan.name}</h3>
        <p>{plan.description}</p>
        <div><strong>&euro;{plan.price}</strong> / month</div>
        <Tokens amount={plan.tokens} />
    </article>
}

function TokenPacks() {
    return <section className="packs">
        <h2>Extra tokens</h2>
        <p>One-time packs for more prompts between monthly refills.</p>
        <div className="plan-grid">
            {packs.map(pack => <div key={pack.tokens}>
                <Tokens amount={pack.tokens} /><strong>&euro;{pack.price}</strong>
            </div>)}
        </div>
    </section>
}

function Pricing() {
    return <>
        <h1>Pricing</h1>
        <h2 className="overview-title">Creator plans</h2>
        <p>Use monthly tokens to create and edit games with AI.<br />
            Every plan includes hosting and multiplayer invites.</p>
        <small>Preview pricing &middot; Purchases coming soon</small>
        <div className="plan-grid">
            {plans.map(plan => <PlanCard key={plan.name} plan={plan} />)}
        </div>
        <a className="cta" href="#pricing">View plans &amp; extra tokens <span aria-hidden="true">&rarr;</span></a>
        <TokenPacks />
    </>
}

createRoot(document.getElementById('plans')!).render(<Pricing />)
for (const slot of document.querySelectorAll('[data-balance]')) {
    createRoot(slot).render(<a className="balance" href="#pricing" aria-label={`Demo balance: ${demoBalance} tokens. View pricing`}>
        <Tokens amount={demoBalance} /><small>Demo</small><b aria-hidden="true">+</b>
    </a>)
}
