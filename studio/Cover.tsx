import { useId } from 'react'

const colors = {
    Sunset: ['#ff788d', '#ffcf7a', '#fff399', '#f68465', '#ae5379', '#512d63'],
    Ocean: ['#5097ff', '#85f7ff', '#ffed90', '#47bfd6', '#2977cf', '#233a87'],
    Forest: ['#66deaa', '#f5fc9b', '#fff8c0', '#77c676', '#1d9977', '#154954'],
}

function Terrain({ theme }: { theme: keyof typeof colors }) {
    const [, , , far, near, front] = colors[theme]
    if (theme === 'Ocean') return <>
        <g transform="translate(523,148) rotate(9)">
            <path fill="#fff9de" d="M-11 0h22l14 94h-50Z" />
            <path fill="#ff6868" d="M-15 24h30l4 26h-38Z M-21 69h42l4 25h-50Z M-20 -17L0 -33L20 -17Z"/>
            <path fill={front} d="M-16 -17h32V3h-32Z" />
            <path fill="#ffec86" d="M-10 -14h20v11h-20Z" />
        </g>
        <path fill={far} d="M0 184Q93 228 154 203T320 209T500 193T640 176V320H0Z"/>
        <path fill={near} d="M0 138Q126 256 198 231T380 233T640 202V320H0Z"/>
        <path fill="white" d="M0 201Q54 228 82 195Q119 207 145 252Q95 215 64 244L0 267Z M640 168Q573 180 536 241Q589 199 640 224Z"/>
        <path fill={front} d="M0 223Q64 229 84 209Q155 291 285 284T524 258Q588 200 640 191V320H0Z"/>
        <path fill={near} d="M0 267l123 21L0 280Z M407 302l187 -31L522 298Z"/>
    </>
    if (theme === 'Forest') return <>
        <path fill={far} d="M0 124Q147 103 279 209Q467 99 640 134V320H0Z"/>
        {[16, 94, 148, 185, 457, 510, 572, 632].map((x, i) =>
            <path key={x} transform={'translate(' + x + ' 276) scale(' + [1.6,1.1,.76,.62,.52,.86,1.3,1.7][i] + ')'}
                fill={near} d="M0 -150L-34 -78L-19 -85L-53 -20L-9 -34V0H9V-34L53 -20L19 -85L34 -78Z"/>)}
        <path fill={front} d="M0 0h31L43 147L113 95L45 176L56 213Q101 183 122 235Q160 206 195 257Q300 307 444 254Q465 209 515 226Q530 167 640 173V320H0Z"/>
        {[98, 529, 573].map((x,i) => <g key={x} transform={'translate(' + x + ' 264) rotate(' + (i ? 12 : -16) + ') scale(' + (i===1 ? .58 : 1) + ')'}>
            <rect x="-7" y="-17" width="14" height="33" rx="6" fill="#ffe2a0"/>
            <path fill="#ff776f" d="M-30 -15Q0 -72 30 -15Q34 -2 0 -2T-30 -15"/>
            <circle fill="white" cx="-7" cy="-25" r="6"/><circle fill="white" cx="12" cy="-16" r="4"/>
        </g>)}
    </>
    return <>
        <path fill={far} d="M0 112L47 148L127 128L174 188L253 170L340 219L459 169L502 177L559 107L640 130V320H0Z"/>
        <path fill={near} d="M0 95L55 103L82 200L167 228L193 210L277 246H428L541 204L576 147L640 116V320H0Z"/>
        <path fill={front} d="M0 194L126 231L147 266L316 290L503 265L532 232L640 201V320H0Z"/>
        <path fill={near} d="M0 258L110 270L25 274Z M462 298L640 258V280Z"/>
    </>
}

// Hop's headphones and ears stay visible even in narrow card crops.
function Hop() {
    return <g transform="translate(321 176) rotate(-10)" stroke="#161519" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" fill="#fffbeb">
        <path fill="#975fff" d="M-25 21Q-97 15 -136 43L-98 43L-114 62Q-71 41 -25 50Z"/>
        <path fill="#ac8aff" d="M-91 74Q-108 70 -104 81Q-96 101 -57 101H54Q91 101 103 77Q106 69 91 74Q50 84 -91 74Z"/>
        <ellipse cx="-42" cy="73" rx="26" ry="15"/>
        <ellipse transform="translate(50 57) rotate(35)" rx="17" ry="26"/>
        <rect x="-36" y="12" width="72" height="65" rx="28"/>
        <circle cx="7" cy="53" r="9" fill="#ffdc39"/>
        <circle cx="-50" cy="42" r="17"/>
        <circle cx="66" cy="11" r="17"/>
        <path d="M-39 -38C-114 -110 -66 -149 -19 -55H1C-5 -161 55 -138 24 -47C85 -24 72 34 8 34C-68 34 -81 1 -39 -38Z"/>
        <path stroke="#ff98ad" strokeWidth="10" d="M-41 -67L-58 -91M17 -72L21 -99"/>
        <rect x="-28" y="-28" width="85" height="49" rx="24" fill="#161519"/>
        <path stroke="#ffdc39" strokeWidth="9" d="M2 -10V3M34 -10V3"/>
        <path fill="none" stroke="#161519" strokeWidth="17" d="M-57 -8Q-60 -61 4 -52"/>
        <path fill="none" stroke="#ac8aff" strokeWidth="7" d="M-57 -8Q-60 -61 4 -52"/>
        <rect x="-77" y="-24" width="38" height="48" rx="17" fill="#ac8aff"/>
        <path stroke="#fff" d="M-63 -10V4"/>
    </g>
}

export function Cover({ theme, mode }: { theme: keyof typeof colors, mode: 'collect' | 'dodge' }) {
    const id = useId()
    const [sky, horizon, sun] = colors[theme]
    return <svg viewBox="0 0 640 320" preserveAspectRatio="xMidYMid slice" style={{display:'block',width:'100%',height:'100%'}} aria-hidden="true">
        <style>{`
            @media (prefers-reduced-motion:no-preference) {
                @keyframes hop-cover-float { to { transform:translateY(-13px) } }
                .hop-cover-float { animation:hop-cover-float 1.65s ease-in-out infinite alternate }
            }
        `}</style>
        <defs>
            <linearGradient id={id} x2="0%" y2="100%">
                <stop stopColor={sky}/><stop offset="80%" stopColor={horizon}/>
            </linearGradient>
        </defs>
        <rect width="640" height="320" fill={'url(#' + id + ')'}/>
        <circle cx="371" cy="157" r="133" fill={sun} opacity=".31"/>
        <circle cx="371" cy="157" r="111" fill={sun}/>
        <path fill="white" opacity=".8" d="M4 82Q6 61 46 64Q74 9 123 61Q167 61 182 82Z M476 61Q498 42 514 48Q540 1 567 39Q589 32 606 61Z"/>
        <Terrain theme={theme}/>
        <ellipse cx="320" cy="288" rx="67" ry="8" opacity=".3"/>
        <g className="hop-cover-float"><Hop/></g>
        {[[169,155,-17],[441,82,17],[461,211,12]].map(([x,y,a],i) =>
            <g key={x} transform={'translate('+x+' '+y+') rotate('+a+')'} stroke="#161519" strokeWidth="6" strokeLinejoin="round">
                <g className="hop-cover-float" style={{animationDelay: (-.6-i*.7)+'s'}}>
                    {mode === 'collect' ? <>
                        <path fill="#ffdb24" d="M0 -34L11 -11L36 -7L18 10L22 34L0 22L-22 34L-18 10L-36 -7L-11 -11Z"/>
                        <path stroke="white" strokeLinecap="round" strokeWidth="5" d="M-16 -2L-6 -4L-1 -14"/>
                    </> : <>
                        <path fill="#ff5c72" d="M0 -35L11 -20L26 -23L23 -7L36 3L21 12L19 29L4 23L-9 34L-16 18L-32 15L-25 0L-31 -16L-13 -17Z"/>
                        <path strokeLinecap="round" d="M-13 -5L-6 0M12 -5L5 0"/>
                    </>}
                </g>
            </g>)}
        {[[100,111],[218,64],[210,202],[397,235],[498,124],[560,99]].map(([x,y]) =>
            <path key={x} transform={'translate('+x+' '+y+')'} fill="white" d="M0 -16Q1 -2 12 0Q1 2 0 16Q-1 2 -12 0Q-1 -2 0 -16"/>)}
    </svg>
}


