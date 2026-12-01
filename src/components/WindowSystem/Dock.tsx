import { useEffect, useRef, useState } from "preact/hooks";
import type {
	DockItemConfig,
	WindowConfig,
	WindowState,
} from "../../lib/types";
import { DockItem } from "./DockItem";
import { DockStack } from "./DockStack";
import styles from "./styles/dock.module.scss";

interface DockEntry extends DockItemConfig {
	shownByDefault?: boolean;
}

interface DockProps {
	appItems: WindowConfig[];
	minimizedWindows: WindowState[];
	onItemClick: (id: string) => void;
	onFocus: (id: string) => void;
	onMinimize: (id: string) => void;
}

export function Dock({ appItems, minimizedWindows, onItemClick }: DockProps) {
	const items: DockEntry[] = [
		...appItems.map((app) => ({
			id: app.id,
			type: "app" as const,
			icon: app.icon,
			label: app.title,
			color: app.color,
			onClick: () => onItemClick(app.id),
			isActive: false,
			shownByDefault: app.shownByDefault ?? true,
		})),
		...minimizedWindows.map((window) => ({
			id: window.id,
			type: "minimized-window" as const,
			icon: "File" as const,
			label: window.title,
			color: window.color,
			onClick: () => onItemClick(window.id),
			isActive: true,
		})),
	];

	const listRef = useRef<HTMLUListElement>(null);
	const [canScroll, setCanScroll] = useState({ left: false, right: false });

	useEffect(() => {
		const list = listRef.current;
		if (!list) return;
		const update = () =>
			setCanScroll({
				left: list.scrollLeft > 1,
				right: list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
			});
		update();
		list.addEventListener("scroll", update, { passive: true });
		const observer = new ResizeObserver(update);
		observer.observe(list);
		return () => {
			list.removeEventListener("scroll", update);
			observer.disconnect();
		};
	}, []);

	const scrollBy = (direction: -1 | 1) =>
		listRef.current?.scrollBy({ left: direction * 124, behavior: "smooth" });

	return (
		<nav class={styles.dock} aria-label="Application dock" data-tutorial="dock">
			<div class={styles.dockInner}>
				<DockArrow direction={-1} disabled={!canScroll.left} onClick={() => scrollBy(-1)} />
				<ul class={styles.dockList} ref={listRef}>
					{items.map((item) => {
						if (item.shownByDefault === false) return null;
						return (
							<li key={item.id} class={styles.dockSlot}>
								<DockItem {...item} />
							</li>
						);
					})}
					<li class={styles.dockSlot}>
						<DockStack />
					</li>
				</ul>
				<DockArrow direction={1} disabled={!canScroll.right} onClick={() => scrollBy(1)} />
			</div>
		</nav>
	);
}

function DockArrow({
	direction,
	disabled,
	onClick,
}: {
	direction: -1 | 1;
	disabled: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			class={styles.dockArrow}
			disabled={disabled}
			onClick={onClick}
			aria-label={direction < 0 ? "Scroll dock left" : "Scroll dock right"}
		>
			<svg width="5" height="5" viewBox="0 0 5 5" shape-rendering="crispEdges" aria-hidden="true">
				<path
					d={direction < 0 ? "M3 0h1v5H3zM2 1h1v3H2zM1 2h1v1H1z" : "M1 0h1v5H1zM2 1h1v3H2zM3 2h1v1H3z"}
					fill="currentColor"
				/>
			</svg>
		</button>
	);
}
