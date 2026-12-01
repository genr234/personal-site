import { useEffect, useRef, useState } from "preact/hooks";
import styles from "./toy.module.scss";

export interface ToyElements {
	/** Full-screen, click-through layer; carries --toy-size, --canvas-size and data-dragging. */
	root: HTMLDivElement;
	/** Moved around with a transform by the toy's controller. */
	body: HTMLDivElement;
	/** The round grab target and keyboard focus. */
	hit: HTMLDivElement;
	canvas: HTMLCanvasElement;
}

interface Props {
	open: boolean;
	onClose: () => void;
	/** Accessible name and instructions for the grab target. */
	label: string;
	closeLabel: string;
	/** Whether the toy takes keyboard focus (and handles keys itself). */
	focusable?: boolean;
	/**
	 * Loads and starts the toy (lazily: its three.js code is only fetched on first open).
	 * `announce` speaks a line to screen readers. Returns the cleanup.
	 */
	mount: (elements: ToyElements, announce: (text: string) => void) => Promise<() => void>;
}

/**
 * The frame every windowless toy shares: no window, just the toy on the desktop with a soft
 * shadow, a hover-only × and a live region.
 */
export function ToyShell({ open, onClose, label, closeLabel, focusable = true, mount }: Props) {
	// Stays mounted through the close animation.
	const [mounted, setMounted] = useState(false);
	const [announcement, setAnnouncement] = useState("");
	const [failed, setFailed] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);
	const hitRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const mountRef = useRef(mount);
	mountRef.current = mount;

	useEffect(() => {
		if (open) {
			setMounted(true);
			return;
		}
		const timer = window.setTimeout(() => setMounted(false), 200);
		return () => window.clearTimeout(timer);
	}, [open]);

	useEffect(() => {
		if (!mounted) return;
		let disposed = false;
		let dispose: (() => void) | undefined;
		setFailed(false);
		setAnnouncement("");
		(async () => {
			const root = rootRef.current;
			const body = bodyRef.current;
			const hit = hitRef.current;
			const canvas = canvasRef.current;
			if (!root || !body || !hit || !canvas) return;
			try {
				const cleanup = await mountRef.current({ root, body, hit, canvas }, setAnnouncement);
				if (disposed) {
					cleanup();
					return;
				}
				dispose = cleanup;
				if (focusable) hit.focus({ preventScroll: true });
			} catch (error) {
				console.error("Toy failed to start", error);
				if (!disposed) setFailed(true);
			}
		})();
		return () => {
			disposed = true;
			dispose?.();
		};
	}, [mounted]);

	if (!mounted) return null;

	return (
		<div ref={rootRef} class={styles.root} data-state={open ? "open" : "closing"}>
			<div ref={bodyRef} class={styles.body}>
				<div class={styles.shadow} aria-hidden="true" />
				<canvas ref={canvasRef} class={styles.canvas} aria-hidden="true" />
				<div
					ref={hitRef}
					class={styles.hit}
					role={focusable ? "button" : "img"}
					tabIndex={focusable ? 0 : undefined}
					aria-label={label}
				/>
				<button type="button" class={styles.close} onClick={onClose} aria-label={closeLabel}>
					<svg width="7" height="7" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true">
						<path
							d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM6 0h1v1H6zM5 1h1v1H5zM4 2h1v1H4zM2 4h1v1H2zM1 5h1v1H1zM0 6h1v1H0z"
							fill="currentColor"
						/>
					</svg>
				</button>
				{failed && <p class={styles.error}>This toy needs WebGL.</p>}
			</div>
			<p class={styles.srOnly} aria-live="polite">
				{announcement}
			</p>
		</div>
	);
}
