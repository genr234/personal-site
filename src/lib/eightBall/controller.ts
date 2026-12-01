import { Quaternion, Vector3 } from "three";
import { pickAnswer } from "./answers";
import { createEightBallScene } from "./scene";

/**
 * Drives the windowless 8-Ball: it follows the pointer while held, keeps its momentum when let
 * go, bounces off the edges of the screen and rolls as it moves. Shaking it (three hard
 * direction changes within a moment, by hand or off the walls) clouds the window; once it is
 * held still or comes to rest it turns its window to you and the die floats up with an answer.
 */

const SHAKE_SPEED = 240; // px/s a stroke has to reach to count
const SHAKE_REVERSALS = 3;
const SHAKE_WINDOW_MS = 1600;
const FRICTION = 2.4; // per second, exponential
const RESTITUTION = 0.55;
const REST_SPEED = 40;
const HOLD_STILL_MS = 320;
const EDGE_MARGIN = 6;
const PICKED_UP_SCALE = 1.06;

interface Options {
	root: HTMLElement;
	ball: HTMLElement;
	hit: HTMLElement;
	canvas: HTMLCanvasElement;
	fontFamily: string;
	onAnswer: (answer: string) => void;
	onClose: () => void;
}

type Phase = "showing-eight" | "clouded" | "turning" | "revealing" | "revealed";

export function mountEightBall(options: Options) {
	const { root, ball, hit, canvas, fontFamily, onAnswer, onClose } = options;
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const view = createEightBallScene(canvas, fontFamily);

	let diameter = 0;
	const layout = () => {
		diameter = Math.round(Math.min(Math.max(Math.min(window.innerWidth, window.innerHeight) * 0.24, 140), 200));
		// The camera frames the unit sphere at 83% of the canvas; the rest is room for the gloss.
		const canvasSize = Math.round(diameter / 0.83);
		root.style.setProperty("--toy-size", `${diameter}px`);
		root.style.setProperty("--canvas-size", `${canvasSize}px`);
		view.resize(canvasSize);
	};
	layout();

	const radius = () => diameter / 2;
	const position = { x: window.innerWidth * 0.64, y: window.innerHeight * 0.42 };
	const velocity = { x: 0, y: 0 };

	// Orientation targets. The "8" is on +Z (facing the camera with no rotation).
	const eightUp = new Quaternion();
	const windowUp = () =>
		new Quaternion()
			.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
			// A slight random cant, the way it never comes to rest perfectly square.
			.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (Math.random() - 0.5) * 0.35));
	let target: Quaternion | null = null;

	let phase: Phase = "showing-eight";
	let answer: string | null = null;
	let pendingAnswer: string | null = null;
	let reveal = 0;
	let lastShookAt = 0;

	// Pointer state.
	let dragging = false;
	let pointerId = -1;
	const grab = { x: 0, y: 0 };
	let pressAt = 0;
	let pressMoved = 0;
	let stillSince = 0;
	const samples: { t: number; x: number; y: number }[] = [];
	const smoothed = { x: 0, y: 0 };
	let strokeDir: { x: number; y: number } | null = null;
	let reversals: number[] = [];

	let frame = 0;
	let lastTime = 0;
	let lift = 0;

	const now = () => performance.now();

	const applyTransform = () => {
		const scale = 1 + (PICKED_UP_SCALE - 1) * lift;
		ball.style.transform = `translate3d(${position.x}px, ${position.y}px, 0) translate(-50%, -50%) scale(${scale})`;
		root.style.setProperty("--lift", lift.toFixed(3));
	};

	const shaken = (time: number) => {
		lastShookAt = time;
		reversals = [];
		strokeDir = null;
		if (phase !== "clouded") {
			phase = "clouded";
			pendingAnswer = pickAnswer(answer ?? undefined);
			target = null;
		}
		wake();
	};

	const countStroke = (vx: number, vy: number, time: number) => {
		const speed = Math.hypot(vx, vy);
		if (speed < SHAKE_SPEED) return;
		const dir = { x: vx / speed, y: vy / speed };
		if (!strokeDir) {
			strokeDir = dir;
			return;
		}
		if (dir.x * strokeDir.x + dir.y * strokeDir.y < -0.35) {
			reversals = reversals.filter((at) => time - at < SHAKE_WINDOW_MS);
			reversals.push(time);
			strokeDir = dir;
			if (reversals.length >= SHAKE_REVERSALS) shaken(time);
		}
	};

	const turnTo = (orientation: Quaternion) => {
		target = orientation;
		wake();
	};

	const roll = (dx: number, dy: number) => {
		const distance = Math.hypot(dx, dy);
		if (distance < 0.01) return;
		// Screen y points down, world y up: rolling right turns about +Y, rolling down about +X.
		const axis = new Vector3(dy / distance, dx / distance, 0);
		view.ball.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, distance / radius()));
	};

	const bounds = () => {
		const r = radius();
		return {
			minX: r + EDGE_MARGIN,
			maxX: window.innerWidth - r - EDGE_MARGIN,
			minY: r + EDGE_MARGIN,
			maxY: window.innerHeight - r - EDGE_MARGIN,
		};
	};

	const step = (time: number) => {
		frame = 0;
		const dt = Math.min((time - (lastTime || time)) / 1000, 1 / 20);
		lastTime = time;
		let busy = false;

		lift += ((dragging ? 1 : 0) - lift) * Math.min(1, dt * 14);
		if (Math.abs((dragging ? 1 : 0) - lift) > 0.002) busy = true;

		const before = { x: position.x, y: position.y };
		if (!dragging) {
			const decay = Math.exp(-FRICTION * dt);
			velocity.x *= decay;
			velocity.y *= decay;
			position.x += velocity.x * dt;
			position.y += velocity.y * dt;
			const box = bounds();
			if (position.x < box.minX || position.x > box.maxX) {
				position.x = Math.min(Math.max(position.x, box.minX), box.maxX);
				velocity.x = -velocity.x * RESTITUTION;
				countStroke(velocity.x, velocity.y, time);
			}
			if (position.y < box.minY || position.y > box.maxY) {
				position.y = Math.min(Math.max(position.y, box.minY), box.maxY);
				velocity.y = -velocity.y * RESTITUTION;
				countStroke(velocity.x, velocity.y, time);
			}
			if (Math.hypot(velocity.x, velocity.y) > 4) busy = true;
			else velocity.x = velocity.y = 0;
		}
		// Wall bounces count as shake strokes too (countStroke above), so you can rattle it off the edges.
		// Rolling is driven by actual travel, so dragging and gliding both spin it.
		if (!target) roll(position.x - before.x, position.y - before.y);

		// Clouded and settled (let go and slowed down, or held still) → turn the window up.
		if (phase === "clouded") {
			busy = true;
			const resting = dragging ? time - stillSince > HOLD_STILL_MS : Math.hypot(velocity.x, velocity.y) < REST_SPEED;
			if (resting && reveal < 0.02 && time - lastShookAt > 200) {
				answer = pendingAnswer ?? pickAnswer();
				pendingAnswer = null;
				view.setAnswer(answer);
				phase = "turning";
				turnTo(windowUp());
			}
		}

		if (target) {
			busy = true;
			const rate = reducedMotion ? 18 : 7;
			view.ball.quaternion.slerp(target, 1 - Math.exp(-rate * dt));
			const angle = view.ball.quaternion.angleTo(target);
			// The die starts rising while the last of the turn plays out.
			if (phase === "turning" && angle < 0.5) {
				phase = "revealing";
			}
			if (angle < 0.01) {
				view.ball.quaternion.copy(target);
				target = null;
			}
		}

		// The die sinks fast when shaken and rises slowly, like it is pushing through syrup.
		const revealTarget = phase === "revealing" || phase === "revealed" ? 1 : 0;
		const revealRate = revealTarget ? (reducedMotion ? 3 : 0.5) : 4;
		const nextReveal =
			revealTarget > reveal
				? Math.min(1, reveal + dt * revealRate)
				: Math.max(0, reveal - dt * revealRate);
		if (nextReveal !== reveal) busy = true;
		reveal = nextReveal;
		if (phase === "revealing" && reveal >= 1) {
			phase = "revealed";
			if (answer) onAnswer(answer);
		}
		view.setReveal(reveal, reducedMotion);

		applyTransform();
		view.render();
		if (busy || dragging) frame = requestAnimationFrame(step);
		else lastTime = 0;
	};

	const wake = () => {
		if (!frame) frame = requestAnimationFrame(step);
	};

	// ---------------------------------------------------------------- pointer

	const onPointerDown = (event: PointerEvent) => {
		if (event.button !== 0 || dragging) return;
		event.preventDefault();
		hit.focus({ preventScroll: true });
		try {
			hit.setPointerCapture(event.pointerId);
		} catch {
			// The pointer is already gone (e.g. a cancelled touch); the drag still works uncaptured.
		}
		pointerId = event.pointerId;
		dragging = true;
		target = phase === "turning" ? target : null;
		velocity.x = velocity.y = 0;
		grab.x = event.clientX - position.x;
		grab.y = event.clientY - position.y;
		pressAt = now();
		pressMoved = 0;
		stillSince = pressAt;
		samples.length = 0;
		samples.push({ t: pressAt, x: event.clientX, y: event.clientY });
		smoothed.x = smoothed.y = 0;
		strokeDir = null;
		root.dataset.dragging = "";
		wake();
	};

	const onPointerMove = (event: PointerEvent) => {
		if (!dragging || event.pointerId !== pointerId) return;
		const time = now();
		const box = bounds();
		const previous = samples[samples.length - 1];
		const nextX = Math.min(Math.max(event.clientX - grab.x, box.minX), box.maxX);
		const nextY = Math.min(Math.max(event.clientY - grab.y, box.minY), box.maxY);
		pressMoved += Math.hypot(nextX - position.x, nextY - position.y);
		if (Math.hypot(nextX - position.x, nextY - position.y) > 1.5) stillSince = time;
		position.x = nextX;
		position.y = nextY;
		samples.push({ t: time, x: event.clientX, y: event.clientY });
		while (samples.length > 2 && time - samples[0].t > 100) samples.shift();

		const dt = Math.max((time - previous.t) / 1000, 1 / 240);
		const vx = (event.clientX - previous.x) / dt;
		const vy = (event.clientY - previous.y) / dt;
		// A short low-pass so a single jittery event can't fake a reversal.
		smoothed.x += (vx - smoothed.x) * 0.5;
		smoothed.y += (vy - smoothed.y) * 0.5;
		countStroke(smoothed.x, smoothed.y, time);
		wake();
	};

	const release = (event: PointerEvent) => {
		if (!dragging || event.pointerId !== pointerId) return;
		dragging = false;
		delete root.dataset.dragging;
		if (hit.hasPointerCapture(event.pointerId)) hit.releasePointerCapture(event.pointerId);
		const time = now();
		const first = samples[0];
		const last = samples[samples.length - 1];
		const span = (last.t - first.t) / 1000;
		// Throw with the speed of the last ~100ms, unless the pointer stopped before letting go.
		if (span > 0.01 && time - last.t < 60) {
			velocity.x = (last.x - first.x) / span;
			velocity.y = (last.y - first.y) / span;
			const speed = Math.hypot(velocity.x, velocity.y);
			const cap = 4200;
			if (speed > cap) {
				velocity.x *= cap / speed;
				velocity.y *= cap / speed;
			}
		}
		if (event.type === "pointerup" && pressMoved < 5 && time - pressAt < 350) tap();
		wake();
	};

	// A tap turns it over: window side up shows the last answer (or tells you to shake it).
	const tap = () => {
		if (phase === "clouded" || phase === "turning") return;
		if (phase === "showing-eight") {
			if (!answer) {
				answer = "SHAKE ME FIRST";
				view.setAnswer(answer);
			}
			phase = "turning";
			turnTo(windowUp());
		} else {
			phase = "showing-eight";
			turnTo(eightUp.clone());
		}
	};

	// ---------------------------------------------------------------- keyboard

	let keyboardShake = 0;
	const shakeByKeyboard = () => {
		if (keyboardShake) return;
		const start = now();
		const origin = { x: position.x, y: position.y };
		const amplitude = reducedMotion ? 6 : 22;
		const tick = () => {
			const t = (now() - start) / 700;
			if (t >= 1) {
				keyboardShake = 0;
				position.x = origin.x;
				position.y = origin.y;
				shaken(now());
				return;
			}
			position.x = origin.x + Math.sin(t * Math.PI * 8) * amplitude * (1 - t);
			position.y = origin.y + Math.sin(t * Math.PI * 5) * amplitude * 0.35 * (1 - t);
			if (phase !== "clouded") {
				phase = "clouded";
				pendingAnswer = pickAnswer(answer ?? undefined);
				target = null;
			}
			lastShookAt = now();
			wake();
			keyboardShake = requestAnimationFrame(tick);
		};
		keyboardShake = requestAnimationFrame(tick);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === " " || event.key === "Enter") {
			event.preventDefault();
			shakeByKeyboard();
		} else if (event.key === "Escape") {
			event.preventDefault();
			onClose();
		} else if (event.key.startsWith("Arrow")) {
			event.preventDefault();
			const nudge = 900;
			if (event.key === "ArrowLeft") velocity.x -= nudge;
			if (event.key === "ArrowRight") velocity.x += nudge;
			if (event.key === "ArrowUp") velocity.y -= nudge;
			if (event.key === "ArrowDown") velocity.y += nudge;
			wake();
		}
	};

	const onResize = () => {
		layout();
		const box = bounds();
		position.x = Math.min(Math.max(position.x, box.minX), box.maxX);
		position.y = Math.min(Math.max(position.y, box.minY), box.maxY);
		wake();
	};

	hit.addEventListener("pointerdown", onPointerDown);
	hit.addEventListener("pointermove", onPointerMove);
	hit.addEventListener("pointerup", release);
	hit.addEventListener("pointercancel", release);
	hit.addEventListener("keydown", onKeyDown);
	window.addEventListener("resize", onResize);

	// Tossed in from just above where it lands, with a little spin.
	velocity.x = reducedMotion ? 0 : -260;
	velocity.y = reducedMotion ? 0 : 120;
	view.ball.quaternion.setFromAxisAngle(new Vector3(0.3, -1, 0).normalize(), reducedMotion ? 0 : 0.5);
	turnTo(eightUp.clone());

	return {
		shake: shakeByKeyboard,
		dispose() {
			cancelAnimationFrame(frame);
			cancelAnimationFrame(keyboardShake);
			hit.removeEventListener("pointerdown", onPointerDown);
			hit.removeEventListener("pointermove", onPointerMove);
			hit.removeEventListener("pointerup", release);
			hit.removeEventListener("pointercancel", release);
			hit.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("resize", onResize);
			view.dispose();
		},
	};
}
