export const studioOrigin = import.meta.env.DEV
    ? 'http://127.0.0.1:5194'
    : location.hostname==='hoprift.com'?'https://studio.hoprift.com':'https://studio.hoprift.ahsmus.com'
