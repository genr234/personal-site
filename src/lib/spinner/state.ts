import { signal } from "@preact/signals";

export const spinnerOpen = signal(false);

export function toggleSpinner() {
	spinnerOpen.value = !spinnerOpen.value;
}
