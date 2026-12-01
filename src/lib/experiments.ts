import type { ReadonlySignal } from "@preact/signals";
import { badApplePlaying, requestBadAppleToggle } from "./badApple/state";
import { eightBallOpen, toggleEightBall } from "./eightBall/state";
import { spinnerOpen, toggleSpinner } from "./spinner/state";
import type { IconName } from "./icons";

export interface Experiment {
	id: string;
	title: string;
	/** How it shows up in the Toys folder, e.g. "bad_apple.mov". */
	file: string;
	/** One line on how it works — the part that makes it portfolio evidence. */
	blurb: string;
	icon: IconName;
	color: string;
	/**
	 * "takeover" experiments draw over the whole desktop, "window" ones open in a window and
	 * "windowless" ones sit loose on the desktop.
	 */
	kind: "takeover" | "window" | "windowless";
	launch: () => void;
	active?: ReadonlySignal<boolean>;
}

export const experiments: Experiment[] = [
	{
		id: "bad-apple",
		title: "Bad Apple",
		file: "bad_apple.mov",
		blurb: "The music video, drawn with up to 250 live windows",
		icon: "Film",
		color: "#e6dfd8",
		kind: "takeover",
		launch: requestBadAppleToggle,
		active: badApplePlaying,
	},
	{
		id: "eight-ball",
		title: "8-Ball",
		file: "8_ball.obj",
		blurb: "A three.js 8-Ball you can throw around and shake for an answer",
		icon: "EightBall",
		color: "#1f3fbf",
		kind: "windowless",
		launch: toggleEightBall,
		active: eightBallOpen,
	},
	{
		id: "fidget-spinner",
		title: "Fidget Spinner",
		file: "spinner.obj",
		blurb: "A three.js fidget spinner with bearing drag and motion blur",
		icon: "Spinner",
		color: "#e0412f",
		kind: "windowless",
		launch: toggleSpinner,
		active: spinnerOpen,
	},
];
