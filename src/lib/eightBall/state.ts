import { signal } from "@preact/signals";

export const eightBallOpen = signal(false);

export function toggleEightBall() {
	eightBallOpen.value = !eightBallOpen.value;
}
