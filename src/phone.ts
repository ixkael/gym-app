// Everything that depends on the phone: sound, screen lock, storage, files.
import meow from './sounds/meow.m4a'
import mewPurr from './sounds/mew-purr.m4a'

let ctx: AudioContext | null = null
/** Must be called from a tap: iOS keeps sound off until then. */
export function unlockSound(onSilent: boolean) {
  try {
    const session = (navigator as any).audioSession
    if (session) session.type = onSilent ? 'playback' : 'ambient'
    if (!ctx) { ctx = new AudioContext(); void loadMeows(ctx) }
    if (ctx.state !== 'running') void ctx.resume()
  } catch { /* no sound: the screen change still signals */ }
}
/** Real cat recordings; where they come from is in src/sounds/README.md. */
const MEOWS = { loud: meow, soft: mewPurr }, ready: Partial<Record<keyof typeof MEOWS, AudioBuffer>> = {}
async function loadMeows(c: AudioContext) {
  await Promise.all((['loud', 'soft'] as const).map(async kind => { try { ready[kind] = await c.decodeAudioData(await (await fetch(MEOWS[kind])).arrayBuffer()) } catch { /* the beeps take over */ } }))
}
/** loud: time is up, two short meows. soft: a quieter sign on the way, one mew with a purr. */
export function signal(kind: 'soft' | 'loud') {
  if (!ctx || ctx.state !== 'running') return
  const sound = ready[kind]
  if (!sound) return beep(kind)
  for (const wait of kind === 'loud' ? [0, sound.duration + 0.12] : [0]) {
    const cat = ctx.createBufferSource(); cat.buffer = sound; cat.connect(ctx.destination); cat.start(ctx.currentTime + wait)
  }
}
/** Only while the recordings are not loaded, or cannot be. */
function beep(kind: 'soft' | 'loud') {
  const notes = kind === 'soft' ? [660] : [880, 880, 1175]
  notes.forEach((f, n) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + n * 0.22
    o.frequency.value = f; o.connect(g).connect(ctx!.destination)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
    o.start(t); o.stop(t + 0.21)
  })
}

/** Keeps the screen on. Reports false when the phone refuses. Returns a stop function. */
export function keepAwake(report: (ok: boolean) => void): () => void {
  let lock: any = null, stopped = false
  const ask = async () => {
    if (stopped || document.visibilityState !== 'visible') return
    try {
      const next = await (navigator as any).wakeLock.request('screen')
      if (stopped) return void next.release()
      lock = next; report(true)
    } catch { report(false) }
  }
  document.addEventListener('visibilitychange', ask); void ask()
  return () => { stopped = true; document.removeEventListener('visibilitychange', ask); void lock?.release() }
}

export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
export const askPersistence = async () => { try { return await navigator.storage.persist() } catch { return false } }
export const isPersistent = async () => { try { return await navigator.storage.persisted() } catch { return false } }

/** Share sheet where possible, otherwise a normal download. False if cancelled. */
export async function giveFile(name: string, text: string): Promise<boolean> {
  const file = new File([text], name, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true }
    catch (e) { if ((e as Error).name === 'AbortError') return false }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return true
}

const ask = (w: ServiceWorker, msg: string) => new Promise<boolean>(done => {
  const c = new MessageChannel(); c.port1.onmessage = e => done(e.data); w.postMessage(msg, [c.port2]); setTimeout(() => done(false), 3000)
})
export async function startOffline() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  try { await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }) } catch { /* works online only */ }
}
export const offlineReady = async () => !!(await navigator.serviceWorker?.getRegistration())?.active
export async function updateReady() {
  const w = (await navigator.serviceWorker?.getRegistration())?.active
  return w ? ask(w, 'update-ready?') : false
}
export async function applyUpdate() {
  const w = (await navigator.serviceWorker?.getRegistration())?.active
  if (w && await ask(w, 'switch')) location.reload()
}
