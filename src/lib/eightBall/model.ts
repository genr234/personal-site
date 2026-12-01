import * as THREE from "three";
import { disposeTree } from "../toys/stage";

/**
 * The 8-Ball model: a glossy black sphere with the "8" decal on +Z and a round window on -Z.
 * Behind the window sits a blue icosahedron die floating in dark liquid; its front face carries
 * the answer. Everything hangs off one group, so rotating `ball` turns the whole toy.
 */

const WINDOW_ANGLE = 0.62; // half-angle of the window cap, in radians
const DECAL_ANGLE = 0.5; // half-angle of the white "8" disc
const DIE_RADIUS = 0.42;
const DIE_COLOR = "#1f3fbf";
const LIQUID_COLOR = "#070b2a";

function drawShell(): HTMLCanvasElement {
	// Equirectangular map for the shell, painted per-pixel so the decal and the window are true
	// circles on the sphere instead of being stretched by the UV seam.
	const width = 1024;
	const height = 512;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d")!;

	// The "8", drawn flat, then sampled through the tangent plane of the decal.
	const glyphSize = 256;
	const glyph = document.createElement("canvas");
	glyph.width = glyphSize;
	glyph.height = glyphSize;
	const glyphContext = glyph.getContext("2d")!;
	glyphContext.fillStyle = "#000";
	glyphContext.textAlign = "center";
	glyphContext.textBaseline = "middle";
	glyphContext.font = 'bold 200px "Helvetica Neue", Helvetica, Arial, sans-serif';
	glyphContext.fillText("8", glyphSize / 2, glyphSize / 2 + 10);
	const glyphPixels = glyphContext.getImageData(0, 0, glyphSize, glyphSize).data;

	const image = context.createImageData(width, height);
	const pixels = image.data;
	const decalCos = Math.cos(DECAL_ANGLE);
	const windowCos = Math.cos(WINDOW_ANGLE);
	const rimCos = Math.cos(WINDOW_ANGLE + 0.05);
	const decalExtent = Math.sin(DECAL_ANGLE);

	for (let y = 0; y < height; y++) {
		// SphereGeometry: v runs 1 → 0 from top (+Y) to bottom, u wraps around from -X through +Z.
		const theta = ((y + 0.5) / height) * Math.PI;
		const sinTheta = Math.sin(theta);
		const dirY = Math.cos(theta);
		for (let x = 0; x < width; x++) {
			const phi = ((x + 0.5) / width) * Math.PI * 2;
			const dirX = -Math.cos(phi) * sinTheta;
			const dirZ = Math.sin(phi) * sinTheta;
			const index = (y * width + x) * 4;
			let r = 8;
			let g = 8;
			let b = 10;
			let a = 255;

			if (dirZ > decalCos) {
				// Smooth the disc's edge over a pixel or two.
				r = g = b = 244;
				const local = { x: dirX / decalExtent, y: dirY / decalExtent };
				const gx = Math.round((local.x * 0.5 + 0.5) * (glyphSize - 1));
				const gy = Math.round((0.5 - local.y * 0.5) * (glyphSize - 1));
				const ink = glyphPixels[(gy * glyphSize + gx) * 4 + 3] / 255;
				r = g = b = 244 - ink * 236;
			} else if (-dirZ > windowCos) {
				a = 0; // cut out: the liquid shows through
			} else if (-dirZ > rimCos) {
				r = g = b = 30; // a faint bezel around the window
			}
			pixels[index] = r;
			pixels[index + 1] = g;
			pixels[index + 2] = b;
			pixels[index + 3] = a;
		}
	}
	context.putImageData(image, 0, 0);
	return canvas;
}

function wrapLines(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
	const words = text.split(" ");
	const lines: string[] = [];
	let line = "";
	for (const word of words) {
		const next = line ? `${line} ${word}` : word;
		if (line && context.measureText(next).width > maxWidth) {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	if (line) lines.push(line);
	return lines;
}

export interface EightBallModel {
	/** The whole toy; its quaternion is driven from outside. */
	ball: THREE.Group;
	/**
	 * amount: 0 = die sunk into the murk, 1 = pressed flat against the window and readable.
	 * calm: reduced motion, so it rises straight without turning.
	 */
	setReveal(amount: number, calm: boolean): void;
	setAnswer(text: string): void;
	dispose(): void;
}

/** anisotropy: the renderer's max, so the decal and the answer stay sharp at an angle. */
export function createEightBallModel(fontFamily: string, anisotropy: number): EightBallModel {
	const ball = new THREE.Group();

	const shellTexture = new THREE.CanvasTexture(drawShell());
	shellTexture.colorSpace = THREE.SRGBColorSpace;
	shellTexture.anisotropy = anisotropy;
	const shellMaterial = new THREE.MeshPhysicalMaterial({
		map: shellTexture,
		alphaTest: 0.5,
		roughness: 0.28,
		metalness: 0,
		clearcoat: 1,
		clearcoatRoughness: 0.06,
		envMapIntensity: 1.1,
		side: THREE.FrontSide,
	});
	const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), shellMaterial);
	ball.add(shell);

	// The glass over the window: nearly invisible, but catches the same reflections as the shell.
	const glassMaterial = new THREE.MeshPhysicalMaterial({
		color: 0x0a0d24,
		roughness: 0.04,
		metalness: 0,
		clearcoat: 1,
		transparent: true,
		opacity: 0.22,
		depthWrite: false,
	});
	const glass = new THREE.Mesh(
		new THREE.SphereGeometry(1.002, 64, 32, 0, Math.PI * 2, 0, WINDOW_ANGLE + 0.01),
		glassMaterial,
	);
	glass.rotation.x = -Math.PI / 2; // the cap is built around +Y; point it at -Z
	ball.add(glass);

	// The inside of the ball, which is all you can see through the window apart from the die.
	const liquid = new THREE.Mesh(
		new THREE.SphereGeometry(0.985, 48, 32),
		new THREE.MeshBasicMaterial({ color: LIQUID_COLOR, side: THREE.BackSide }),
	);
	ball.add(liquid);

	// The die: one face is turned to point straight out of the window.
	const dieGroup = new THREE.Group();
	ball.add(dieGroup);
	const dieGeometry = new THREE.IcosahedronGeometry(DIE_RADIUS, 0);
	// Opaque: it surfaces by taking on less of the liquid's colour, not by going see-through.
	const dieMaterial = new THREE.MeshStandardMaterial({
		color: DIE_COLOR,
		roughness: 0.55,
		flatShading: true,
	});
	const die = new THREE.Mesh(dieGeometry, dieMaterial);
	const position = dieGeometry.getAttribute("position");
	const a = new THREE.Vector3().fromBufferAttribute(position, 0);
	const b = new THREE.Vector3().fromBufferAttribute(position, 1);
	const c = new THREE.Vector3().fromBufferAttribute(position, 2);
	const centroid = a.clone().add(b).add(c).divideScalar(3);
	const normal = centroid.clone().normalize();
	const alignFace = new THREE.Quaternion().setFromUnitVectors(normal, new THREE.Vector3(0, 0, -1));
	die.quaternion.copy(alignFace);
	// Also spin about the view axis so the face's triangle sits point-down, like the real thing.
	// Seen through the window (from -Z), screen x is -local x, and a +Z rotation turns clockwise.
	const aView = a.clone().applyQuaternion(alignFace);
	const spin = Math.atan2(aView.y, -aView.x);
	const pointDown = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), spin + Math.PI / 2);
	die.quaternion.premultiply(pointDown);
	dieGroup.add(die);

	const edge = a.distanceTo(b);
	const faceDistance = centroid.length();
	const textCanvas = document.createElement("canvas");
	textCanvas.width = 512;
	textCanvas.height = 512;
	const textTexture = new THREE.CanvasTexture(textCanvas);
	textTexture.colorSpace = THREE.SRGBColorSpace;
	textTexture.anisotropy = anisotropy;
	const textMaterial = new THREE.MeshBasicMaterial({ map: textTexture, transparent: true, depthWrite: false });
	// The plane spans the face's bounding square: side = edge length.
	const text = new THREE.Mesh(new THREE.PlaneGeometry(edge, edge), textMaterial);
	text.rotation.y = Math.PI; // face -Z
	text.position.set(0, 0, -(faceDistance + 0.002));
	dieGroup.add(text);

	const drawAnswer = (answer: string) => {
		const context = textCanvas.getContext("2d")!;
		const size = textCanvas.width;
		context.clearRect(0, 0, size, size);
		// The triangle the face occupies on this square, point-down; height = edge·√3/2.
		const triHeight = (size * Math.sqrt(3)) / 2;
		const centroidY = size / 2; // the face's centroid sits at the plane's centre
		const apexY = centroidY + (2 / 3) * triHeight;
		const baseY = centroidY - triHeight / 3;
		context.save();
		context.beginPath();
		context.moveTo(size / 2, apexY);
		context.lineTo(0, baseY);
		context.lineTo(size, baseY);
		context.closePath();
		context.fillStyle = "#2c55e0";
		context.fill();
		context.restore();

		context.fillStyle = "#eef2ff";
		context.textAlign = "center";
		context.textBaseline = "middle";
		let fontSize = 62;
		let lines: string[] = [];
		// Shrink until it fits the upper part of the triangle.
		while (fontSize > 26) {
			context.font = `${fontSize}px ${fontFamily}`;
			lines = wrapLines(context, answer, size * 0.5);
			// Long single words ("CONCENTRATE") can't wrap, so width has to fit as well as height.
			const widest = Math.max(...lines.map((line) => context.measureText(line).width));
			if (lines.length * fontSize * 1.05 <= triHeight * 0.48 && widest <= size * 0.58) break;
			fontSize -= 4;
		}
		const lineHeight = fontSize * 1.05;
		const blockTop = centroidY - (lines.length * lineHeight) / 2 + lineHeight / 2 - fontSize * 0.25;
		lines.forEach((line, index) => context.fillText(line, size / 2, blockTop + index * lineHeight));
		textTexture.needsUpdate = true;
	};

	// Like the real toy: the triangle drifts up out of the ink, turning a little as it comes,
	// and settles flat against the window. It starts the colour of the liquid and clears as it
	// nears the glass, the face fading in over it, so the words come through last.
	const liquidColor = new THREE.Color(LIQUID_COLOR);
	const dieColor = new THREE.Color(DIE_COLOR);
	const tiltAxis = new THREE.Vector3(1, 0, 0);
	const zAxis = new THREE.Vector3(0, 0, 1);
	const tilt = new THREE.Quaternion();
	let twist = 0.4;
	let lastAmount = 0;

	const setReveal = (amount: number, calm: boolean) => {
		const t = THREE.MathUtils.clamp(amount, 0, 1);
		if (lastAmount === 0 && t > 0) {
			// Each answer drifts up at its own slight angle.
			const angle = Math.random() * Math.PI * 2;
			tiltAxis.set(Math.cos(angle), Math.sin(angle), 0);
			twist = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.25);
		}
		lastAmount = t;

		const rise = 1 - (1 - t) ** 3; // fast out of the deep, slowing as it reaches the glass
		const away = calm ? 0 : 1 - rise;
		dieGroup.position.set(0, 0, -0.05 - rise * 0.47);
		tilt.setFromAxisAngle(tiltAxis, away * 0.35);
		dieGroup.quaternion.setFromAxisAngle(zAxis, away * twist).multiply(tilt);

		const clear = rise ** 2;
		dieMaterial.color.copy(liquidColor).lerp(dieColor, clear);
		textMaterial.opacity = clear ** 1.5;
		dieGroup.visible = t > 0.001;
	};

	setReveal(0, true);

	return {
		ball,
		setReveal,
		setAnswer: drawAnswer,
		dispose: () => {
			disposeTree(ball);
			shellTexture.dispose();
			textTexture.dispose();
		},
	};
}
