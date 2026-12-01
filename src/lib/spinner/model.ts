import * as THREE from "three";
import { disposeTree } from "../toys/stage";
import { createDesign, type DesignName } from "./designs";

/**
 * A fidget spinner: a body from one of the designs in designs.ts, with steel bearings lining
 * its lobe holes where it has them, spinning around a centre cap that stays still under your
 * finger. Faces +Z, about one unit in radius. Design, colour and finish change on the fly.
 *
 * Motion blur: above a few radians per frame a single crisp body strobes (the wagon-wheel
 * effect), so the rotor is drawn instead as a short fan of faded copies covering the angle it
 * swept during the frame. Fully overlapping, they add up to an opaque body; spread out, a smear.
 */

const THICKNESS = 0.2;
const BLUR_COPIES = 8;
/** How opaque the copies add up to when they all overlap. */
const BLUR_COVERAGE = 0.97;
const BLUR_FROM = 0.04; // radians swept per frame before blurring kicks in

export const spinnerColors = ["#e0412f", "#2f6fe0", "#1fa060", "#8b4de0", "#e09a1f", "#2a2a30", "#c8ccd4"];

interface Finish {
	metalness: number;
	roughness: number;
	clearcoat: number;
	clearcoatRoughness: number;
}

export const spinnerFinishes = {
	anodised: { metalness: 0.75, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2 },
	gloss: { metalness: 0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 },
	matte: { metalness: 0, roughness: 0.85, clearcoat: 0, clearcoatRoughness: 0.5 },
	chrome: { metalness: 1, roughness: 0.07, clearcoat: 0, clearcoatRoughness: 0 },
} satisfies Record<string, Finish>;
export type SpinnerFinish = keyof typeof spinnerFinishes;
export const finishOrder = Object.keys(spinnerFinishes) as SpinnerFinish[];

export interface SpinnerModel {
	/** The whole toy: tilt and lean this. */
	group: THREE.Group;
	/** Scales the spinning part, for a little pop when it changes design. */
	rotorScale(scale: number): void;
	/** Spin angle in radians and how far it turned this frame (for the blur). */
	setSpin(angle: number, sweep: number): void;
	setColor(color: string): void;
	setFinish(finish: SpinnerFinish): void;
	setDesign(design: DesignName): void;
	dispose(): void;
}

/** A flat washer facing Z, centred on z = 0. */
function ringGeometry(outer: number, inner: number, depth: number) {
	const shape = new THREE.Shape();
	shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
	const bore = new THREE.Path();
	bore.absarc(0, 0, inner, 0, Math.PI * 2, true);
	shape.holes.push(bore);
	const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 40 });
	geometry.translate(0, 0, -depth / 2);
	return geometry;
}

export function createSpinnerModel(): SpinnerModel {
	const group = new THREE.Group();

	const bodyMaterial = new THREE.MeshPhysicalMaterial({ color: spinnerColors[0], ...spinnerFinishes.anodised });
	const steel = new THREE.MeshStandardMaterial({ color: 0xd9dde3, metalness: 1, roughness: 0.18 });
	const darkSteel = new THREE.MeshStandardMaterial({ color: 0x4a4f58, metalness: 1, roughness: 0.4 });

	// Transparent twins of each material for the blur copies, made once and kept across rebuilds.
	const ghostMaterials = new Map<THREE.Material, THREE.Material>();
	const ghostOpacity = 1 - (1 - BLUR_COVERAGE) ** (1 / BLUR_COPIES);
	const ghostOf = (source: THREE.Material) => {
		let material = ghostMaterials.get(source);
		if (!material) {
			material = source.clone();
			material.transparent = true;
			material.opacity = ghostOpacity;
			material.depthWrite = false;
			ghostMaterials.set(source, material);
		}
		return material;
	};
	const ghostBody = ghostOf(bodyMaterial) as THREE.MeshPhysicalMaterial;

	// ---------------------------------------------------------------- rotor (spins)
	const buildRotor = (name: DesignName) => {
		const design = createDesign(name);
		const rotor = new THREE.Group();
		const bevel = 0.03;
		const bodyGeometry = new THREE.ExtrudeGeometry(design.shape, {
			depth: THICKNESS - bevel * 2,
			bevelEnabled: true,
			bevelThickness: bevel,
			bevelSize: bevel * 0.8,
			bevelSegments: 3,
			curveSegments: 32,
		});
		bodyGeometry.translate(0, 0, -(THICKNESS - bevel * 2) / 2);
		rotor.add(new THREE.Mesh(bodyGeometry, bodyMaterial));

		// Bearings stay open in the middle so the desktop shows through: each hole is lined with a
		// thin steel race and a ring of balls, and nothing fills the bore.
		const races = new Map<number, { race: THREE.BufferGeometry; balls: THREE.BufferGeometry }>();
		for (const bearing of design.bearings) {
			let parts = races.get(bearing.r);
			if (!parts) {
				parts = {
					race: ringGeometry(bearing.r + 0.004, bearing.r * 0.86, THICKNESS * 0.9),
					balls: new THREE.TorusGeometry(bearing.r * 0.86, bearing.r * 0.07, 8, 40),
				};
				races.set(bearing.r, parts);
			}
			const group = new THREE.Group();
			group.position.set(bearing.x, bearing.y, 0);
			group.add(new THREE.Mesh(parts.race, steel));
			for (const side of [1, -1]) {
				const balls = new THREE.Mesh(parts.balls, darkSteel);
				balls.position.z = THICKNESS * 0.45 * side;
				group.add(balls);
			}
			rotor.add(group);
		}

		const ghosts = Array.from({ length: BLUR_COPIES }, () => {
			const ghost = rotor.clone(true);
			ghost.traverse((object) => {
				if (object instanceof THREE.Mesh) object.material = ghostOf(object.material as THREE.Material);
			});
			ghost.visible = false;
			return ghost;
		});
		return { rotor, ghosts, symmetry: design.symmetry };
	};

	const spinning = new THREE.Group();
	group.add(spinning);
	let parts = buildRotor("classic");
	spinning.add(parts.rotor, ...parts.ghosts);

	const disposeRotor = () => {
		// Geometries only: materials are shared and outlive the rebuild.
		const geometries = new Set<THREE.BufferGeometry>();
		parts.rotor.traverse((object) => {
			if (object instanceof THREE.Mesh) geometries.add(object.geometry);
		});
		for (const geometry of geometries) geometry.dispose();
		spinning.remove(parts.rotor, ...parts.ghosts);
	};

	// ---------------------------------------------------------------- cap (stays still)
	// A domed button on each face, joined through the centre hole.
	const capProfile = [
		[0, -0.19],
		[0.12, -0.188],
		[0.2, -0.178],
		[0.25, -0.16],
		[0.275, -0.13],
		[0.28, -0.1],
		[0.28, 0.1],
		[0.275, 0.13],
		[0.25, 0.16],
		[0.2, 0.178],
		[0.12, 0.188],
		[0, 0.19],
	].map(([x, y]) => new THREE.Vector2(x, y));
	const cap = new THREE.Group();
	const capGeometry = new THREE.LatheGeometry(capProfile, 48);
	capGeometry.rotateX(Math.PI / 2);
	cap.add(new THREE.Mesh(capGeometry, steel));
	for (const side of [1, -1]) {
		const groove = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.012, 8, 48), darkSteel);
		groove.position.z = 0.18 * side;
		groove.scale.z = 0.5;
		cap.add(groove);
	}
	group.add(cap);

	let lastAngle = 0;
	let lastSweep = 0;
	const setSpin = (angle: number, sweep: number) => {
		lastAngle = angle;
		lastSweep = sweep;
		// Past one symmetry step per frame it's a uniform smear anyway.
		const spread = Math.min(Math.abs(sweep), (Math.PI * 2) / parts.symmetry);
		const blur = spread > BLUR_FROM;
		parts.rotor.visible = !blur;
		parts.rotor.rotation.z = angle;
		parts.ghosts.forEach((ghost, index) => {
			ghost.visible = blur;
			// Trail back over the arc it covered since the last frame.
			ghost.rotation.z = angle - Math.sign(sweep) * spread * (index / (BLUR_COPIES - 1));
		});
	};

	return {
		group,
		rotorScale: (scale) => spinning.scale.setScalar(scale),
		setSpin,
		setColor: (color) => {
			bodyMaterial.color.set(color);
			ghostBody.color.set(color);
		},
		setFinish: (finish) => {
			const values = spinnerFinishes[finish];
			Object.assign(bodyMaterial, values);
			Object.assign(ghostBody, values);
		},
		setDesign: (name) => {
			disposeRotor();
			parts = buildRotor(name);
			spinning.add(parts.rotor, ...parts.ghosts);
			setSpin(lastAngle, lastSweep);
		},
		dispose: () => {
			disposeRotor();
			disposeTree(cap);
			bodyMaterial.dispose();
			steel.dispose();
			darkSteel.dispose();
			for (const material of ghostMaterials.values()) material.dispose();
		},
	};
}
