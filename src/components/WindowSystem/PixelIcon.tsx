import type { IconName } from "../../lib/icons";

/** CC0 pixel icons by Telex Operator — see public/dock/CREDITS.md. */
const iconFiles: Record<IconName, string> = {
	Disc3: "/dock/music.png",
	Dices: "/dock/toys.png",
	EightBall: "/dock/8ball.png", // the set's circle16, scaled 2x with an 8 decal added
	Spinner: "/dock/spinner.png", // drawn on the set's 16px grid, scaled 2x
	Film: "/dock/film.png",
	Folder: "/dock/projects.png",
	Mail: "/dock/contact.png",
	User: "/dock/about.png",
	FileText: "/dock/blog.png",
	File: "/dock/file.png",
};

interface PixelIconProps {
	name: IconName;
	size?: number;
	class?: string;
}

export function PixelIcon({ name, size = 32, class: className }: PixelIconProps) {
	return (
		<img
			class={className}
			src={iconFiles[name]}
			width={size}
			height={size}
			alt=""
			draggable={false}
			style={{ imageRendering: "pixelated" }}
		/>
	);
}
