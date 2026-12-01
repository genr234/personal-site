// Turntable sound effects played alongside the YouTube embed. The embed's audio
// can't be processed, so physical interactions are sold with these samples instead.
// Clips live in public/sfx (CC0, see CREDITS.md there).

export type SfxName =
	| "needleDrop"
	| "needleLift"
	| "scratchShort"
	| "recordStop";

const CLIPS: Record<SfxName, { src: string; gain: number }> = {
	// Gains even out the clips' very different loudness (measured in LUFS)
	needleDrop: { src: "/sfx/needle-drop.mp3", gain: 2.2 },
	needleLift: { src: "/sfx/needle-lift.mp3", gain: 8 },
	scratchShort: { src: "/sfx/scratch-short.mp3", gain: 0.45 },
	recordStop: { src: "/sfx/record-stop.mp3", gain: 0.35 },
};

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let loading: Promise<void> | null = null;
const buffers = new Map<SfxName, AudioBuffer>();
let volume = 0.7;

function load() {
	if (!ctx || loading) return loading;
	const audio = ctx;
	loading = Promise.all(
		(Object.keys(CLIPS) as SfxName[]).map(async (name) => {
			try {
				const res = await fetch(CLIPS[name].src);
				buffers.set(name, await audio.decodeAudioData(await res.arrayBuffer()));
			} catch {
				// A missing clip just stays silent
			}
		}),
	).then(() => undefined);
	return loading;
}

/** Browsers only allow audio after a user gesture, so call this from one. */
export function unlockSfx() {
	if (typeof window === "undefined") return;
	if (!ctx) {
		const AudioCtx =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext: typeof AudioContext })
				.webkitAudioContext;
		if (!AudioCtx) return;
		ctx = new AudioCtx();
		master = ctx.createGain();
		master.gain.value = volume;
		master.connect(ctx.destination);
	}
	if (ctx.state === "suspended") void ctx.resume();
	void load();
}

export function playSfx(
	name: SfxName,
	{ rate = 1, gain = 1 }: { rate?: number; gain?: number } = {},
) {
	if (!ctx || !master) return;
	const buffer = buffers.get(name);
	if (!buffer) return;
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	source.playbackRate.value = rate;
	const g = ctx.createGain();
	g.gain.value = CLIPS[name].gain * gain;
	source.connect(g).connect(master);
	source.start();
}

/** Effects follow the player's volume so they never overpower the music. */
export function setSfxVolume(v: number) {
	volume = v;
	if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}

// ── Drawer sounds: synthesized, so there's no clip to fetch ──

let noise: AudioBuffer | null = null;
function noiseBuffer(audio: AudioContext) {
	if (noise) return noise;
	noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
	const data = noise.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	return noise;
}

/** A wooden drawer landing shut: a low body knock plus a short dull click. */
export function playThud(strength = 1) {
	if (!ctx || !master) return;
	const s = Math.max(0.15, Math.min(1, strength));
	const t = ctx.currentTime;

	const body = ctx.createOscillator();
	body.type = "sine";
	body.frequency.setValueAtTime(110, t);
	body.frequency.exponentialRampToValueAtTime(55, t + 0.12);
	const bodyGain = ctx.createGain();
	bodyGain.gain.setValueAtTime(0.9 * s, t);
	bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
	body.connect(bodyGain).connect(master);
	body.start(t);
	body.stop(t + 0.2);

	const knock = ctx.createBufferSource();
	knock.buffer = noiseBuffer(ctx);
	const lp = ctx.createBiquadFilter();
	lp.type = "bandpass";
	lp.frequency.value = 700;
	lp.Q.value = 1.2;
	const knockGain = ctx.createGain();
	knockGain.gain.setValueAtTime(0.7 * s, t);
	knockGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
	knock.connect(lp).connect(knockGain).connect(master);
	knock.start(t, Math.random() * 0.5, 0.08);
}

/** Wood sliding on runners; drive its loudness with the drawer's speed. */
export function startSlide() {
	if (!ctx || !master) return null;
	const audio = ctx;
	const src = audio.createBufferSource();
	src.buffer = noiseBuffer(audio);
	src.loop = true;
	const bp = audio.createBiquadFilter();
	bp.type = "bandpass";
	bp.frequency.value = 320;
	bp.Q.value = 0.8;
	const g = audio.createGain();
	g.gain.value = 0;
	src.connect(bp).connect(g).connect(master);
	src.start();
	return {
		/** speed in px/ms */
		set(speed: number) {
			const v = Math.min(1, Math.abs(speed) / 1.5);
			g.gain.setTargetAtTime(v * 0.35, audio.currentTime, 0.03);
			bp.frequency.setTargetAtTime(260 + v * 240, audio.currentTime, 0.05);
		},
		stop() {
			g.gain.setTargetAtTime(0, audio.currentTime, 0.04);
			src.stop(audio.currentTime + 0.2);
		},
	};
}
