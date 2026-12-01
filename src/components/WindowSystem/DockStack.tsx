import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { experiments } from "../../lib/experiments";
import { PixelIcon } from "./PixelIcon";
import styles from "./styles/dock.module.scss";

export function DockStack() {
	const [open, setOpen] = useState(false);
	// Stays true for the length of the close animation so the window can animate out.
	const [mounted, setMounted] = useState(false);
	const [anchor, setAnchor] = useState({ left: 8, bottom: 96, width: 248, originX: 200 });
	const rootRef = useRef<HTMLDivElement>(null);
	const windowRef = useRef<HTMLElement>(null);

	// The dock clips its overflow (for the scrolling list), so the Toys window is portalled
	// to <body> and pinned just above the Toys tile.
	const placeWindow = () => {
		const trigger = triggerRef.current;
		const dock = trigger?.closest("nav");
		if (!trigger || !dock) return;
		const tile = trigger.getBoundingClientRect();
		const width = Math.min(248, window.innerWidth - 16);
		const left = Math.min(Math.max(tile.right - width, 8), window.innerWidth - width - 8);
		const originX = tile.left + tile.width / 2 - left;
		setAnchor({ left, width, originX, bottom: window.innerHeight - dock.getBoundingClientRect().top + 10 });
	};
	const triggerRef = useRef<HTMLButtonElement>(null);
	const anyActive = experiments.some((experiment) => experiment.active?.value);

	useEffect(() => {
		if (open) {
			setMounted(true);
			return;
		}
		const timer = window.setTimeout(() => setMounted(false), 160);
		return () => window.clearTimeout(timer);
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target as Node;
			if (!rootRef.current?.contains(target) && !windowRef.current?.contains(target)) setOpen(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.stopPropagation();
			setOpen(false);
			triggerRef.current?.focus();
		};
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown, true);
		window.addEventListener("resize", placeWindow);
		// The window mounts in the same commit, so focus its first file on the next frame.
		const frame = requestAnimationFrame(() =>
			windowRef.current
				?.querySelector<HTMLButtonElement>(`.${styles.toysFile}`)
				?.focus({ preventScroll: true }),
		);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown, true);
			window.removeEventListener("resize", placeWindow);
			cancelAnimationFrame(frame);
		};
	}, [open]);

	return (
		<div class={styles.stack} ref={rootRef}>
			{mounted && createPortal(
				<section
					ref={windowRef}
					class={styles.toysWindow}
					data-state={open ? "open" : "closing"}
					id="dock-toys"
					aria-label="Toys"
					style={{
						left: `${anchor.left}px`,
						bottom: `${anchor.bottom}px`,
						width: `${anchor.width}px`,
						transformOrigin: `${anchor.originX}px calc(100% + 10px)`,
					}}
				>
					<header class={styles.toysHeader}>
						<button
							type="button"
							class={styles.toysClose}
							onClick={() => {
								setOpen(false);
								triggerRef.current?.focus();
							}}
							aria-label="Close Toys"
						>
							<svg width="7" height="7" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true">
								<path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM6 0h1v1H6zM5 1h1v1H5zM4 2h1v1H4zM2 4h1v1H2zM1 5h1v1H1zM0 6h1v1H0z" fill="currentColor" />
							</svg>
						</button>
					</header>
					<ul class={styles.toysGrid}>
						{experiments.map((experiment) => {
							const active = experiment.active?.value ?? false;
							return (
								<li key={experiment.id}>
									<button
										type="button"
										class={styles.toysFile}
										onClick={() => {
											setOpen(false);
											experiment.launch();
										}}
										title={experiment.blurb}
										aria-label={`${active ? "Stop" : "Open"} ${experiment.file}: ${experiment.blurb}`}
									>
										<span class={styles.toysFileIcon}>
											<PixelIcon name={experiment.icon} size={32} />
											{active && <span class={styles.toysFileActive} />}
										</span>
										<span class={styles.toysFileName}>{experiment.file}</span>
									</button>
								</li>
							);
						})}
					</ul>
					<footer class={styles.toysStatus}>
						{experiments.length} {experiments.length === 1 ? "item" : "items"}
					</footer>
				</section>,
				document.body,
			)}
			<button
				ref={triggerRef}
				type="button"
				class={[styles.dockItem, open && styles.dockItemPressed].filter(Boolean).join(" ")}
				onClick={() => {
					if (!open) placeWindow();
					setOpen((value) => !value);
				}}
				title="Toys"
				aria-label="Toys"
				aria-expanded={open}
				aria-controls="dock-toys"
			>
				<span class={styles.tileInner}>
					<PixelIcon name="Dices" class={styles.icon} />
					<span class={styles.label}>Toys</span>
				</span>
				{anyActive && <span class={styles.activeIndicator} />}
			</button>
		</div>
	);
}
