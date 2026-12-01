import { Quaternion, Vector3 } from "three";
import { createToyStage } from "../toys/stage";
import { type DesignName, designNames } from "./designs";
import { createSpinnerModel, finishOrder, type SpinnerFinish, spinnerColors } from "./model";

/**
 * The windowless fidget spinner. Everything is done with the spinner itself, no extra UI:
 *
 * - grab an arm and swipe to spin it; let go mid-swipe to send it
 * - grab the cap in the middle to carry it or throw it
 * - right-drag, Shift-drag or two-finger drag to tumble it in 3D (a spinning one resists, like a
 *   gyroscope); double-click an arm to stand it back up
 * - scroll over it, or press and hold an arm, to change design; tap the cap for the next colour,
 *   press and hold it for the next finish
 *
 * Nothing explains this in words. Instead: the first time it opens it flicks through every design
 * as it lands, so you know there are more; the cursor shows a scroll hint over the arms and a hand
 * over the cap; holding squeezes it before it pops, so a long press feels deliberate; and a new
 * design arrives with a quarter turn.
 *
 * Design, colour and finish are remembered in this browser, as is having seen the intro.
 */

const CAP_GRAB = 0.34; // fraction of the radius that counts as the cap
const MAX_SPIN = 75; // rad/s, about 12 turns a second
const AIR_DRAG = 0.085; // per second, proportional to speed
const BEARING_DRAG = 0.32; // rad/s², constant
const FRICTION = 2.4;
const RESTITUTION = 0.55;
const EDGE_MARGIN = 6;
const PICKED_UP_SCALE = 1.05;
const LONG_PRESS_MS = 450;
const WHEEL_STEP = 80; // accumulated wheel delta per design change
const STORAGE_KEY = "genr235.spinner";
const INTRO_KEY = "genr235.spinner.intro";
const HOLD_DELAY_MS = 120; // a tap never starts the squeeze

interface Options {
	root: HTMLElement;
	body: HTMLElement;
	hit: HTMLElement;
	canvas: HTMLCanvasElement;
	onStopped: (seconds: number) => void;
	onChange: (description: string) => void;
}

interface Setup {
	design: DesignName;
	color: string;
	finish: SpinnerFinish;
}

function loadSetup(): Setup {
	const fallback: Setup = {
		design: "classic",
		color: spinnerColors[Math.floor(Math.random() * spinnerColors.length)],
		finish: "anodised",
	};
	try {
		const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Setup> | null;
		if (!saved) return fallback;
		return {
			design: designNames.includes(saved.design as DesignName) ? (saved.design as DesignName) : fallback.design,
			color: spinnerColors.includes(saved.color ?? "") ? (saved.color as string) : fallback.color,
			finish: finishOrder.includes(saved.finish as SpinnerFinish) ? (saved.finish as SpinnerFinish) : fallback.finish,
		};
	} catch {
		return fallback;
	}
}

function saveSetup(setup: Setup) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(setup));
	} catch {
		// Private mode or blocked storage: it just won't be remembered.
	}
}

const next = <T>(list: readonly T[], current: T, step = 1) =>
	list[(list.indexOf(current) + step + list.length) % list.length];

export function mountSpinner({ root, body, hit, canvas, onStopped, onChange }: Options) {
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const stage = createToyStage(canvas);
	const model = createSpinnerModel();
	stage.scene.add(model.group);

	const setup = loadSetup();
	model.setDesign(setup.design);
	model.setColor(setup.color);
	model.setFinish(setup.finish);

	let diameter = 0;
	const layout = () => {
		diameter = Math.round(Math.min(Math.max(Math.min(window.innerWidth, window.innerHeight) * 0.28, 150), 230));
		const canvasSize = Math.round(diameter / 0.83);
		root.style.setProperty("--toy-size", `${diameter}px`);
		root.style.setProperty("--canvas-size", `${canvasSize}px`);
		stage.resize(canvasSize);
	};
	layout();
	const radius = () => diameter / 2;

	const position = { x: window.innerWidth * 0.36, y: window.innerHeight * 0.45 };
	const velocity = { x: 0, y: 0 };
	let angle = 0;
	let spin = reducedMotion ? 0 : 9; // tossed in with a little twirl
	let spinStartedAt = performance.now();
	let lift = 0;
	let pop = 0; // 1 right after a change, easing back to 0
	let kick = 0; // radians still to turn from a design change
	const lean = { x: 0, y: 0 };

	// Starts upright, face-on; double-clicking an arm brings it back here.
	const restOrientation = new Quaternion();
	const orientation = restOrientation.clone();
	const tumble = { x: 0, y: 0 }; // rad/s about the screen's x and y axes
	let standingUp = false;

	type Grab = "move" | "spin" | "tumble";
	let grab: Grab | null = null;
	const pointers = new Map<number, { x: number; y: number }>();
	let primaryId = -1;
	const offset = { x: 0, y: 0 };
	let grabAngle = 0;
	let grabFacing = 1;
	let pressAt = 0;
	let pressMoved = 0;
	let longPressTimer = 0;
	let longPressed = false;
	const samples: { t: number; x: number; y: number; angle: number }[] = [];

	let frame = 0;
	let lastTime = 0;

	const bounds = () => {
		const r = radius();
		return {
			minX: r + EDGE_MARGIN,
			maxX: window.innerWidth - r - EDGE_MARGIN,
			minY: r + EDGE_MARGIN,
			maxY: window.innerHeight - r - EDGE_MARGIN,
		};
	};

	/** +1 when the face is towards you, -1 when it's been flipped over (spins read reversed). */
	const facing = () => (new Vector3(0, 0, 1).applyQuaternion(orientation).z >= 0 ? 1 : -1);

	/** Gyroscopic stiffness: the faster it spins, the less a push tips it. */
	const gyro = () => 1 / (1 + Math.abs(spin) / 15);

	const turn = (dx: number, dy: number) => {
		// Trackball: horizontal motion turns about the screen's y axis, vertical about its x axis.
		const q = new Quaternion()
			.setFromAxisAngle(new Vector3(0, 1, 0), dx)
			.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), dy));
		orientation.premultiply(q).normalize();
	};

	const leanQuaternion = new Quaternion();
	const leanAxis = new Vector3();

	const step = (time: number) => {
		frame = 0;
		const dt = Math.min((time - (lastTime || time)) / 1000, 1 / 20);
		lastTime = time;
		let busy = false;

		const lifted = grab === "move" ? 1 : 0;
		lift += (lifted - lift) * Math.min(1, dt * 14);
		if (Math.abs(lifted - lift) > 0.002) busy = true;

		// ---- travel
		const before = { x: position.x, y: position.y };
		if (grab !== "move") {
			const decay = Math.exp(-FRICTION * dt);
			velocity.x *= decay;
			velocity.y *= decay;
			position.x += velocity.x * dt;
			position.y += velocity.y * dt;
			const box = bounds();
			if (position.x < box.minX || position.x > box.maxX) {
				position.x = Math.min(Math.max(position.x, box.minX), box.maxX);
				velocity.x = -velocity.x * RESTITUTION;
			}
			if (position.y < box.minY || position.y > box.maxY) {
				position.y = Math.min(Math.max(position.y, box.minY), box.maxY);
				velocity.y = -velocity.y * RESTITUTION;
			}
			if (Math.hypot(velocity.x, velocity.y) > 4) busy = true;
			else velocity.x = velocity.y = 0;
		}
		const travel = dt > 0 ? { x: (position.x - before.x) / dt, y: (position.y - before.y) / dt } : { x: 0, y: 0 };

		// ---- spin
		let sweep = spin * dt;
		if (grab !== "spin") {
			if (spin !== 0) {
				const slowed = Math.abs(spin) - (AIR_DRAG * Math.abs(spin) + BEARING_DRAG) * dt;
				if (slowed <= 0.02) {
					spin = 0;
					const seconds = (time - spinStartedAt) / 1000;
					if (seconds > 2) onStopped(seconds);
				} else {
					spin = Math.sign(spin) * slowed;
					busy = true;
				}
			}
			sweep = spin * dt;
			angle += sweep;
		}
		if (Math.abs(kick) > 0.001) {
			const turnBy = kick * (1 - Math.exp(-14 * dt));
			angle += turnBy;
			kick -= turnBy;
			busy = true;
		} else kick = 0;
		model.setSpin(angle, reducedMotion ? 0 : sweep);

		// ---- tumble: coasts after a flick, then settles where it is
		if (grab !== "tumble" && (tumble.x || tumble.y)) {
			turn(tumble.y * dt, tumble.x * dt);
			const decay = Math.exp(-3.5 * dt);
			tumble.x *= decay;
			tumble.y *= decay;
			if (Math.hypot(tumble.x, tumble.y) < 0.02) tumble.x = tumble.y = 0;
			busy = true;
		}
		if (standingUp) {
			orientation.slerp(restOrientation, 1 - Math.exp(-(reducedMotion ? 30 : 9) * dt));
			if (orientation.angleTo(restOrientation) < 0.002) {
				orientation.copy(restOrientation);
				standingUp = false;
			}
			busy = true;
		}

		// ---- lean into the direction it's being carried
		const stiffness = gyro();
		const targetLean = reducedMotion
			? { x: 0, y: 0 }
			: {
					x: Math.max(-1, Math.min(1, travel.x / 2400)) * 0.35 * stiffness,
					y: Math.max(-1, Math.min(1, travel.y / 2400)) * 0.35 * stiffness,
				};
		const follow = Math.min(1, dt * 10);
		lean.x += (targetLean.x - lean.x) * follow;
		lean.y += (targetLean.y - lean.y) * follow;
		if (Math.abs(lean.x) + Math.abs(lean.y) > 0.001) busy = true;
		leanAxis.set(lean.y, lean.x, 0);
		const leanAngle = leanAxis.length();
		if (leanAngle > 0) leanQuaternion.setFromAxisAngle(leanAxis.normalize(), leanAngle);
		else leanQuaternion.identity();
		model.group.quaternion.copy(leanQuaternion).multiply(orientation);

		// ---- a little pop when it changes, so you see that something happened
		if (pop > 0) {
			pop = Math.max(0, pop - dt * 5);
			busy = true;
		}
		// Holding still on it squeezes it, building up to the pop when the press lands.
		const holding =
			(grab === "move" || grab === "spin") && !longPressed && pressMoved < 5
				? Math.min(1, Math.max(0, (time - pressAt - HOLD_DELAY_MS) / (LONG_PRESS_MS - HOLD_DELAY_MS)))
				: 0;
		model.rotorScale((1 - 0.08 * holding * holding) * (1 - 0.1 * Math.sin(pop * Math.PI)));

		const scale = 1 + (PICKED_UP_SCALE - 1) * lift;
		body.style.transform = `translate3d(${position.x}px, ${position.y}px, 0) translate(-50%, -50%) scale(${scale})`;
		root.style.setProperty("--lift", lift.toFixed(3));
		stage.render();

		if (busy || grab) frame = requestAnimationFrame(step);
		else lastTime = 0;
	};

	const wake = () => {
		if (!frame) frame = requestAnimationFrame(step);
	};

	// ---------------------------------------------------------------- customising

	const changed = (description: string) => {
		saveSetup(setup);
		pop = reducedMotion ? 0 : 1;
		onChange(description);
		wake();
	};
	const cycleDesign = (direction: number) => {
		cancelIntro();
		setup.design = next(designNames, setup.design, direction);
		model.setDesign(setup.design);
		if (!reducedMotion) kick -= direction * (Math.PI / 2);
		changed(`${setup.design} design`);
	};
	const cycleColor = () => {
		setup.color = next(spinnerColors, setup.color);
		model.setColor(setup.color);
		changed("new colour");
	};
	const cycleFinish = () => {
		setup.finish = next(finishOrder, setup.finish);
		model.setFinish(setup.finish);
		changed(`${setup.finish} finish`);
	};
	// ---- first open: flick through every design while it spins in, landing on the saved one
	let introTimers: number[] = [];
	const cancelIntro = () => {
		if (!introTimers.length) return;
		for (const timer of introTimers) window.clearTimeout(timer);
		introTimers = [];
		model.setDesign(setup.design);
		wake();
	};
	const seenIntro = (() => {
		try {
			return localStorage.getItem(INTRO_KEY) === "1";
		} catch {
			return true; // can't remember it, so don't replay it every time
		}
	})();
	if (!seenIntro && !reducedMotion) {
		try {
			localStorage.setItem(INTRO_KEY, "1");
		} catch {
			// Fine: it'll play again next time.
		}
		spin = 16;
		const order = [...designNames.filter((name) => name !== setup.design), setup.design];
		introTimers = order.map((name, index) =>
			window.setTimeout(
				() => {
					model.setDesign(name);
					pop = 0.6;
					if (index === order.length - 1) introTimers = [];
					wake();
				},
				150 + index * 140,
			),
		);
	}

	const standUp = () => {
		tumble.x = tumble.y = 0;
		standingUp = true;
		wake();
	};

	// ---------------------------------------------------------------- pointer

	const pointerAngle = (x: number, y: number) => Math.atan2(-(y - position.y), x - position.x);

	const startTumble = () => {
		window.clearTimeout(longPressTimer);
		grab = "tumble";
		standingUp = false;
		tumble.x = tumble.y = 0;
		samples.length = 0;
		const centre = midpoint();
		samples.push({ t: performance.now(), x: centre.x, y: centre.y, angle: 0 });
		root.dataset.dragging = "";
	};

	const midpoint = () => {
		let x = 0;
		let y = 0;
		for (const point of pointers.values()) {
			x += point.x;
			y += point.y;
		}
		return { x: x / pointers.size, y: y / pointers.size };
	};

	const onPointerDown = (event: PointerEvent) => {
		const secondary = event.button === 2 || (event.button === 0 && (event.shiftKey || event.altKey));
		if (event.button !== 0 && !secondary) return;
		event.preventDefault();
		try {
			hit.setPointerCapture(event.pointerId);
		} catch {
			// The pointer is already gone; the drag still works uncaptured.
		}
		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

		// A second finger turns whatever the first was doing into a tumble.
		if (pointers.size === 2) {
			if (grab === "spin") spin = 0;
			startTumble();
			wake();
			return;
		}
		if (grab) return;

		cancelIntro();
		primaryId = event.pointerId;
		pressAt = performance.now();
		pressMoved = 0;
		longPressed = false;
		samples.length = 0;

		if (secondary) {
			startTumble();
			wake();
			return;
		}

		const distance = Math.hypot(event.clientX - position.x, event.clientY - position.y);
		const pointer = pointerAngle(event.clientX, event.clientY);
		samples.push({ t: pressAt, x: event.clientX, y: event.clientY, angle: pointer });
		if (distance < radius() * CAP_GRAB) {
			grab = "move";
			velocity.x = velocity.y = 0;
			offset.x = event.clientX - position.x;
			offset.y = event.clientY - position.y;
			// Press and hold the cap (without moving it) for the next finish.
			longPressTimer = window.setTimeout(() => {
				if (grab === "move" && pressMoved < 5) {
					longPressed = true;
					cycleFinish();
				}
			}, LONG_PRESS_MS);
		} else {
			grab = "spin";
			// Catching it stops it dead, like a finger on a real one.
			spin = 0;
			grabFacing = facing();
			grabAngle = grabFacing * pointer - angle;
			// Press and hold an arm (without turning it) for the next design. This is the touch
			// screen's way to change design, where there's no wheel.
			longPressTimer = window.setTimeout(() => {
				if (grab === "spin" && pressMoved < 5) {
					longPressed = true;
					cycleDesign(1);
				}
			}, LONG_PRESS_MS);
		}
		root.dataset.dragging = "";
		wake();
	};

	const onPointerMove = (event: PointerEvent) => {
		const tracked = pointers.get(event.pointerId);
		if (!tracked) {
			// Hovering with a mouse: hint at what each part does through the cursor.
			if (event.pointerType === "mouse") {
				const distance = Math.hypot(event.clientX - position.x, event.clientY - position.y);
				hit.dataset.zone = distance < radius() * CAP_GRAB ? "cap" : "arm";
			}
			return;
		}
		const time = performance.now();
		pressMoved += Math.hypot(event.clientX - tracked.x, event.clientY - tracked.y);
		tracked.x = event.clientX;
		tracked.y = event.clientY;

		if (grab === "tumble") {
			const centre = midpoint();
			const previous = samples[samples.length - 1];
			const k = (gyro() * 1.6) / radius();
			turn((centre.x - previous.x) * k, (centre.y - previous.y) * k);
			samples.push({ t: time, x: centre.x, y: centre.y, angle: 0 });
		} else if (event.pointerId !== primaryId) {
			return;
		} else if (grab === "move") {
			const box = bounds();
			position.x = Math.min(Math.max(event.clientX - offset.x, box.minX), box.maxX);
			position.y = Math.min(Math.max(event.clientY - offset.y, box.minY), box.maxY);
			samples.push({ t: time, x: event.clientX, y: event.clientY, angle: 0 });
		} else if (grab === "spin") {
			// Unwrap so the angle keeps counting past ±π.
			const previous = samples[samples.length - 1];
			let pointer = pointerAngle(event.clientX, event.clientY);
			while (pointer - previous.angle > Math.PI) pointer -= Math.PI * 2;
			while (pointer - previous.angle < -Math.PI) pointer += Math.PI * 2;
			angle = grabFacing * pointer - grabAngle;
			const dt = Math.max((time - previous.t) / 1000, 1 / 240);
			spin = (grabFacing * (pointer - previous.angle)) / dt;
			samples.push({ t: time, x: event.clientX, y: event.clientY, angle: pointer });
		}
		while (samples.length > 2 && time - samples[0].t > 90) samples.shift();
		wake();
	};

	const release = (event: PointerEvent) => {
		if (!pointers.has(event.pointerId)) return;
		pointers.delete(event.pointerId);
		if (hit.hasPointerCapture(event.pointerId)) hit.releasePointerCapture(event.pointerId);
		if (!grab) return;
		// While a finger is still down the tumble carries on with what's left.
		if (grab === "tumble" && pointers.size > 0) {
			const centre = midpoint();
			samples.length = 0;
			samples.push({ t: performance.now(), x: centre.x, y: centre.y, angle: 0 });
			return;
		}
		if (grab !== "tumble" && event.pointerId !== primaryId) return;

		const kind = grab;
		grab = null;
		pointers.clear();
		window.clearTimeout(longPressTimer);
		delete root.dataset.dragging;
		const time = performance.now();
		const first = samples[0];
		const last = samples[samples.length - 1];
		const span = first && last ? (last.t - first.t) / 1000 : 0;
		const fresh = span > 0.01 && time - last.t < 70;

		if (kind === "move") {
			if (fresh) {
				velocity.x = (last.x - first.x) / span;
				velocity.y = (last.y - first.y) / span;
				const speed = Math.hypot(velocity.x, velocity.y);
				if (speed > 4200) {
					velocity.x *= 4200 / speed;
					velocity.y *= 4200 / speed;
				}
			}
			const tapped = event.type === "pointerup" && pressMoved < 5 && time - pressAt < LONG_PRESS_MS;
			if (tapped && !longPressed) cycleColor();
		} else if (kind === "spin") {
			spin = fresh ? (grabFacing * (last.angle - first.angle)) / span : 0;
			spin = Math.max(-MAX_SPIN, Math.min(MAX_SPIN, spin));
			if (Math.abs(spin) < 0.3) spin = 0;
			spinStartedAt = time;
		} else if (fresh && !reducedMotion) {
			const k = (gyro() * 1.6) / radius();
			tumble.x = ((last.y - first.y) / span) * k;
			tumble.y = ((last.x - first.x) / span) * k;
		}
		wake();
	};

	const onDoubleClick = (event: MouseEvent) => {
		// On the arms; the cap's taps already mean "colour".
		if (Math.hypot(event.clientX - position.x, event.clientY - position.y) >= radius() * CAP_GRAB) standUp();
	};

	let wheelTotal = 0;
	const onWheel = (event: WheelEvent) => {
		event.preventDefault();
		cancelIntro();
		// Trackpads send lots of small deltas, mice a few big ones; both add up to steps.
		wheelTotal += event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
		while (Math.abs(wheelTotal) >= WHEEL_STEP) {
			const direction = Math.sign(wheelTotal);
			wheelTotal -= direction * WHEEL_STEP;
			cycleDesign(direction);
		}
	};

	const onContextMenu = (event: Event) => event.preventDefault();
	const onPointerLeave = () => {
		delete hit.dataset.zone;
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
	hit.addEventListener("dblclick", onDoubleClick);
	hit.addEventListener("wheel", onWheel, { passive: false });
	hit.addEventListener("contextmenu", onContextMenu);
	hit.addEventListener("pointerleave", onPointerLeave);
	window.addEventListener("resize", onResize);
	wake();

	return {
		dispose() {
			cancelAnimationFrame(frame);
			window.clearTimeout(longPressTimer);
			hit.removeEventListener("pointerdown", onPointerDown);
			hit.removeEventListener("pointermove", onPointerMove);
			hit.removeEventListener("pointerup", release);
			hit.removeEventListener("pointercancel", release);
			hit.removeEventListener("dblclick", onDoubleClick);
			hit.removeEventListener("wheel", onWheel);
			hit.removeEventListener("contextmenu", onContextMenu);
			hit.removeEventListener("pointerleave", onPointerLeave);
			cancelIntro();
			window.removeEventListener("resize", onResize);
			model.dispose();
			stage.dispose();
		},
	};
}
