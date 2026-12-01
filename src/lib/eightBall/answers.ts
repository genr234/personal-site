/** The classic toy's twenty faces: ten yes, five non-committal, five no. */
export const answers = [
	"IT IS CERTAIN",
	"IT IS DECIDEDLY SO",
	"WITHOUT A DOUBT",
	"YES DEFINITELY",
	"YOU MAY RELY ON IT",
	"AS I SEE IT, YES",
	"MOST LIKELY",
	"OUTLOOK GOOD",
	"YES",
	"SIGNS POINT TO YES",
	"REPLY HAZY, TRY AGAIN",
	"ASK AGAIN LATER",
	"BETTER NOT TELL YOU NOW",
	"CANNOT PREDICT NOW",
	"CONCENTRATE AND ASK AGAIN",
	"DON'T COUNT ON IT",
	"MY REPLY IS NO",
	"MY SOURCES SAY NO",
	"OUTLOOK NOT SO GOOD",
	"VERY DOUBTFUL",
] as const;

export function pickAnswer(previous?: string): string {
	let next: string;
	do next = answers[Math.floor(Math.random() * answers.length)];
	while (next === previous);
	return next;
}
