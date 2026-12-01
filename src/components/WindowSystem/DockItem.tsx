import styles from "./styles/dock.module.scss";
import type { DockItemConfig } from "../../lib/types";
import type { IconName } from "../../lib/icons";
import { PixelIcon } from "./PixelIcon";

interface DockItemProps extends DockItemConfig {
	icon: IconName;
}

export function DockItem({ icon, label, onClick, isActive }: DockItemProps) {
	return (
		<button
			type="button"
			class={[styles.dockItem, isActive && styles.active].filter(Boolean).join(" ")}
			onClick={onClick}
			title={`Open ${label}`}
			aria-label={`Open ${label} window`}
			aria-pressed={isActive}
		>
			<span class={styles.tileInner}>
				<PixelIcon name={icon} class={styles.icon} />
				<span class={styles.label}>{label}</span>
			</span>
			{isActive && <span class={styles.activeIndicator} />}
		</button>
	);
}
