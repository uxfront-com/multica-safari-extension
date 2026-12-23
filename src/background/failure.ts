/** A failure with a sentence the interface can show. */
export class Failure extends Error {
	readonly code: string;

	constructor(code: string, message: string) {
		super(message);
		this.name = "Failure";
		this.code = code;
	}
}

interface FailureDescription {
	code: string;
	message: string;
}

/** Any thrown value as a code and a sentence to show. */
export function describeFailure(error: unknown): FailureDescription {
	if (typeof error !== "object" || error === null) {
		return { code: UNEXPECTED, message: String(error) };
	}
	return {
		code: "code" in error && typeof error.code === "string" ? error.code : UNEXPECTED,
		message: "message" in error ? String(error.message) : UNEXPECTED,
	};
}

const UNEXPECTED = "unexpected";
