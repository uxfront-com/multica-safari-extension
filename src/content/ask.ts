import type { Reply, Requests, RequestType } from "../shared/messages.js";

export type Ask = <T extends RequestType>(
	type: T,
	input: Requests[T]["input"],
) => Promise<Requests[T]["output"]>;

/** Asks the background script, and throws an error with a sentence to show when it can't do it. */
export const ask: Ask = async <T extends RequestType>(type: T, input: Requests[T]["input"]) => {
	const reply: Reply<Requests[T]["output"]> | undefined = await browser.runtime.sendMessage({
		...input,
		type,
	});
	if (!reply) {
		throw new Error("The extension didn't answer. Reload the page and try again.");
	}
	if (!reply.ok) {
		throw new Error(reply.message);
	}
	return reply.value;
};

export function reasonOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
