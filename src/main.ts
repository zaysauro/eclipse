import { Game } from './game/game';
declare const __DEV__: boolean;
const g = new Game(document.getElementById('app')!); (window as any).ECLIPSE = g; document.getElementById('pre')?.remove(); if (location.hash.includes('norender')) g.noRender = true;
g.init().then(() => { (window as any).ready = 1; }).catch(e => { console.error(e); const s = document.querySelector('#load span'); if (s) s.textContent = /WebGL|context/i.test(String(e)) ? 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.' : 'Something went wrong while loading: ' + (e?.message ?? e); });
document.addEventListener('visibilitychange', () => { if (document.hidden && g.mode === 'play') g.openMenu('system'); });
void (typeof __DEV__);
