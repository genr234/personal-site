import { createToyStage } from "../toys/stage";
import { createEightBallModel, type EightBallModel } from "./model";

export interface EightBallScene extends Omit<EightBallModel, "dispose"> {
	resize(sizePx: number): void;
	render(): void;
	dispose(): void;
}

export function createEightBallScene(canvas: HTMLCanvasElement, fontFamily: string): EightBallScene {
	const stage = createToyStage(canvas);
	const model = createEightBallModel(fontFamily, stage.anisotropy);
	stage.scene.add(model.ball);
	return {
		ball: model.ball,
		setReveal: model.setReveal,
		setAnswer: model.setAnswer,
		resize: stage.resize,
		render: stage.render,
		dispose: () => {
			model.dispose();
			stage.dispose();
		},
	};
}
