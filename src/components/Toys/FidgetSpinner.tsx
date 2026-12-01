import { spinnerOpen } from "../../lib/spinner/state";
import { ToyShell } from "./ToyShell";

const close = () => {
	spinnerOpen.value = false;
};

export function FidgetSpinner() {
	return (
		<ToyShell
			open={spinnerOpen.value}
			onClose={close}
			label="Fidget spinner"
			closeLabel="Put the fidget spinner away"
			focusable={false}
			mount={async ({ root, body, hit, canvas }, announce) => {
				const { mountSpinner } = await import("../../lib/spinner/controller");
				return mountSpinner({
					root,
					body,
					hit,
					canvas,
					onStopped: (seconds) => announce(`Spun for ${Math.round(seconds)} seconds`),
					onChange: announce,
				}).dispose;
			}}
		/>
	);
}
