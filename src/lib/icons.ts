import {
	CircleDot,
	Disc3,
	Fan,
	File,
	FileText,
	Film,
	Dices,
	Folder,
	Mail,
	User,
	type LucideIcon,
} from "lucide-preact";

export const iconMap = {
	EightBall: CircleDot,
	Spinner: Fan,
	Disc3,
	File,
	FileText,
	Film,
	Dices,
	Folder,
	Mail,
	User,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof iconMap;
