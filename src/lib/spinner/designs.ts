import * as THREE from "three";

/**
 * Spinner body designs, as 2D outlines for extrusion. Simple ones (classic, bar, hex) after the
 * everyday lobed spinners, and stylish ones after real premium and printed spinners: spoked
 * wheels, machined gears, ninja stars and mandalas. Every cut-out is a real hole, so the desktop
 * shows through. Bodies are about one unit in radius, with a 0.2 hole in the middle for the cap.
 */

export interface SpinnerDesign {
	name: string;
	shape: THREE.Shape;
	/** Holes to line with a steel race and a ring of balls (x, y, radius). */
	bearings: { x: number; y: number; r: number }[];
	/** Rotational symmetry: past 2π/symmetry per frame the blur is a uniform smear. */
	symmetry: number;
}

const CAP_HOLE = 0.2;

function circle(x: number, y: number, r: number) {
	const path = new THREE.Path();
	path.absarc(x, y, r, 0, Math.PI * 2, true);
	return path;
}

/** An outline from a radius-per-angle function (every design here is star-shaped from the centre). */
function polarShape(radius: (angle: number) => number, samples = 480) {
	const points: THREE.Vector2[] = [];
	for (let index = 0; index < samples; index++) {
		const angle = (index / samples) * Math.PI * 2;
		const r = radius(angle);
		points.push(new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r));
	}
	return new THREE.Shape(points);
}

/** Smooth union, so lobes flow into the hub with a fillet instead of a crease. */
function smoothMin(a: number, b: number, k: number) {
	const h = Math.max(k - Math.abs(a - b), 0) / k;
	return Math.min(a, b) - (h * h * k) / 4;
}

/** Walks a ray out from the centre to where a distance field crosses zero. */
function radiusFromField(field: (x: number, y: number) => number) {
	return (angle: number) => {
		let inside = 0;
		let outside = 1.3;
		for (let step = 0; step < 24; step++) {
			const middle = (inside + outside) / 2;
			if (field(Math.cos(angle) * middle, Math.sin(angle) * middle) < 0) inside = middle;
			else outside = middle;
		}
		return inside;
	};
}

/** The everyday spinner: n round lobes, each holding a bearing. */
function lobed(name: string, arms: number, hub = 0.44): SpinnerDesign {
	const distance = 0.6;
	const lobe = Math.min(0.38, distance * Math.sin(Math.PI / arms) * 0.86);
	const angles = Array.from({ length: arms }, (_, index) => Math.PI / 2 + (index * Math.PI * 2) / arms);
	const shape = polarShape(
		radiusFromField((x, y) => {
			let d = Math.hypot(x, y) - hub;
			for (const angle of angles) {
				d = smoothMin(d, Math.hypot(x - Math.cos(angle) * distance, y - Math.sin(angle) * distance) - lobe, 0.3);
			}
			return d;
		}),
		240,
	);
	const bearings = angles.map((angle) => ({
		x: Math.cos(angle) * distance,
		y: Math.sin(angle) * distance,
		r: lobe * 0.67,
	}));
	for (const bearing of bearings) shape.holes.push(circle(bearing.x, bearing.y, bearing.r));
	shape.holes.push(circle(0, 0, CAP_HOLE));
	return { name, shape, bearings, symmetry: arms };
}

/** A rim on spokes, with open windows between them. */
function wheel(): SpinnerDesign {
	const spokes = 5;
	const outer = 0.98;
	const rimInner = 0.78;
	const hub = 0.36;
	const spokeHalfWidth = 0.075;
	const shape = polarShape(() => outer, 160);
	for (let index = 0; index < spokes; index++) {
		const start = Math.PI / 2 + (index * Math.PI * 2) / spokes;
		const end = start + (Math.PI * 2) / spokes;
		// Trim the window back from each spoke by the spoke's half-width at that radius.
		const window = new THREE.Path();
		window.absarc(0, 0, rimInner, start + spokeHalfWidth / rimInner, end - spokeHalfWidth / rimInner, false);
		window.absarc(0, 0, hub, end - spokeHalfWidth / hub, start + spokeHalfWidth / hub, true);
		window.closePath();
		shape.holes.push(window);
	}
	shape.holes.push(circle(0, 0, CAP_HOLE));
	return { name: "wheel", shape, bearings: [], symmetry: spokes };
}

/** A machined gear: square-ish teeth round the edge and a ring of lightening holes. */
function gear(): SpinnerDesign {
	const teeth = 14;
	const root = 0.86;
	const tip = 0.98;
	const shape = polarShape((angle) => {
		// Trapezoid teeth: flat top, flat root, steep flanks.
		const phase = (((angle * teeth) / (Math.PI * 2)) % 1 + 1) % 1;
		const flank = 0.12;
		let t: number;
		if (phase < 0.25) t = 1;
		else if (phase < 0.25 + flank) t = 1 - (phase - 0.25) / flank;
		else if (phase < 0.75 - flank) t = 0;
		else if (phase < 0.75) t = (phase - (0.75 - flank)) / flank;
		else t = 1;
		return root + (tip - root) * t;
	}, 14 * 40);
	const holes = 6;
	for (let index = 0; index < holes; index++) {
		const angle = Math.PI / 2 + (index * Math.PI * 2) / holes;
		shape.holes.push(circle(Math.cos(angle) * 0.56, Math.sin(angle) * 0.56, 0.17));
	}
	shape.holes.push(circle(0, 0, CAP_HOLE));
	return { name: "gear", shape, bearings: [], symmetry: holes };
}

/** A four-bladed throwing star with swept, concave edges. */
function shuriken(): SpinnerDesign {
	const blades = 4;
	const shape = polarShape((angle) => {
		const phase = (((angle * blades) / (Math.PI * 2)) % 1 + 1) % 1; // 0 = tip
		const fromTip = Math.min(phase, 1 - phase) * 2; // 0 at a tip, 1 between blades
		// A hooked blade: one edge swept further than the other.
		const swept = phase < 0.5 ? fromTip ** 0.55 : fromTip ** 0.8;
		return 0.98 - 0.58 * swept;
	}, 480);
	for (let index = 0; index < blades; index++) {
		// Down the middle of each blade, where there's metal to spare.
		const angle = (index * Math.PI * 2) / blades;
		shape.holes.push(circle(Math.cos(angle) * 0.55, Math.sin(angle) * 0.55, 0.06));
	}
	shape.holes.push(circle(0, 0, CAP_HOLE));
	return { name: "shuriken", shape, bearings: [], symmetry: blades };
}

/** Scalloped petals with two rings of round cut-outs. */
function mandala(): SpinnerDesign {
	const petals = 12;
	const shape = polarShape((angle) => {
		const wave = Math.abs(Math.cos((angle * petals) / 2));
		return 0.86 + 0.12 * wave ** 0.6;
	}, 480);
	for (let index = 0; index < petals; index++) {
		const angle = (index * Math.PI * 2) / petals;
		shape.holes.push(circle(Math.cos(angle) * 0.76, Math.sin(angle) * 0.76, 0.07));
	}
	for (let index = 0; index < 6; index++) {
		const angle = Math.PI / 6 + (index * Math.PI * 2) / 6;
		shape.holes.push(circle(Math.cos(angle) * 0.47, Math.sin(angle) * 0.47, 0.14));
	}
	shape.holes.push(circle(0, 0, CAP_HOLE));
	return { name: "mandala", shape, bearings: [], symmetry: 6 };
}

export const designNames = ["classic", "bar", "hex", "wheel", "gear", "shuriken", "mandala"] as const;
export type DesignName = (typeof designNames)[number];

export function createDesign(name: DesignName): SpinnerDesign {
	switch (name) {
		case "classic":
			return lobed(name, 3);
		case "bar":
			return lobed(name, 2, 0.4);
		case "hex":
			return lobed(name, 6, 0.5);
		case "wheel":
			return wheel();
		case "gear":
			return gear();
		case "shuriken":
			return shuriken();
		case "mandala":
			return mandala();
	}
}
