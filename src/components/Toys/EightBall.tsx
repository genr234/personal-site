import { eightBallOpen } from "../../lib/eightBall/state";
import { ToyShell } from "./ToyShell";

const ANSWER_FONT = '"Pixel Operator", ui-monospace, monospace';

const close = () => {
	eightBallOpen.value = false;
};

export function EightBall() {
	return (
		<ToyShell
			open={eightBallOpen.value}
			onClose={close}
			label="8-Ball. Drag and shake it, or press Space to shake. Tap to turn it over. Escape puts it away."
			closeLabel="Put the 8-Ball away"
			mount={async ({ root, body, hit, canvas }, announce) => {
				const [{ mountEightBall }] = await Promise.all([
					import("../../lib/eightBall/controller"),
					document.fonts.load(`48px ${ANSWER_FONT}`).catch(() => undefined),
				]);
				return mountEightBall({
					root,
					ball: body,
					hit,
					canvas,
					fontFamily: ANSWER_FONT,
					onAnswer: (answer) => announce(`The 8-Ball says: ${answer.toLowerCase()}`),
					onClose: close,
				}).dispose;
			}}
		/>
	);
}
