import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * What every windowless 3D toy stands on: a transparent renderer, studio reflections, a key
 * light and a long-lens camera looking down -Z. The toy adds its own model to `scene`.
 */
export interface ToyStage {
	scene: THREE.Scene;
	/** The renderer's max anisotropy, for textures that should stay sharp at an angle. */
	anisotropy: number;
	resize(sizePx: number): void;
	render(): void;
	dispose(): void;
}

export function createToyStage(canvas: HTMLCanvasElement): ToyStage {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.setClearColor(0x000000, 0);

	const scene = new THREE.Scene();
	const pmrem = new THREE.PMREMGenerator(renderer);
	const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
	scene.environment = environment;

	// Narrow lens from far away keeps things round on screen. A unit-radius object fills 83% of
	// the canvas; the rest is room for gloss.
	const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 50);
	camera.position.set(0, 0, 6.2);

	const key = new THREE.DirectionalLight(0xffffff, 1.6);
	key.position.set(-2, 3, 4);
	scene.add(key);
	scene.add(new THREE.AmbientLight(0xffffff, 0.15));

	return {
		scene,
		anisotropy: renderer.capabilities.getMaxAnisotropy(),
		resize: (sizePx) => renderer.setSize(sizePx, sizePx, false),
		render: () => renderer.render(scene, camera),
		dispose: () => {
			environment.dispose();
			pmrem.dispose();
			renderer.dispose();
		},
	};
}

/** Frees every geometry and material under `root`. */
export function disposeTree(root: THREE.Object3D) {
	root.traverse((object) => {
		if (object instanceof THREE.Mesh) {
			object.geometry.dispose();
			const materials = Array.isArray(object.material) ? object.material : [object.material];
			for (const material of materials) material.dispose();
		}
	});
}
