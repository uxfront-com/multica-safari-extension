import type { Label, Option } from "../shared/messages.js";
import { describeFailure } from "./failure.js";

/** Each operation the native part does. */
export interface Operations {
	workspaces: { input: object; output: Array<Option> };
	targets: {
		input: { workspaceId: string };
		output: { projects: Array<Option>; agents: Array<Option> };
	};
	/** The workspace's issue labels. */
	labels: { input: { workspaceId: string }; output: Array<Label> };
	upload: {
		input: { workspaceId: string; name: string; pngBase64: string };
		output: { attachmentId: string };
	};
	createChat: {
		input: { workspaceId: string; projectId: string; agentId: string; title: string };
		output: { chatId: string; url: string };
	};
	sendMessage: {
		input: {
			workspaceId: string;
			chatId: string;
			submissionId: string;
			content: string;
			attachmentIds: Array<string>;
		};
		/** The attachments Multica put on the message. */
		output: { attachmentIds: Array<string> };
	};
}

export type Operation = keyof Operations;

/** A message to the native part. */
export type NativeRequest<T extends Operation = Operation> = {
	[K in T]: { op: K } & Operations[K]["input"];
}[T];

export interface NativeFailure {
	ok: false;
	code: string;
	message: string;
	/** `unknown` means Multica may have acted on the request. */
	delivery: "refused" | "unknown";
	/** The HTTP status, when Multica answered. */
	status?: number;
}

export type NativeReply<T> = { ok: true; value: T } | NativeFailure;

/** Asks the native part, and never throws: a native part that breaks off is a failure of unknown delivery. */
export type CallNative = <K extends Operation>(
	op: K,
	input: Operations[K]["input"],
) => Promise<NativeReply<Operations[K]["output"]>>;

/** The app's id. Safari ignores it, and always asks the extension's own native part. */
const APPLICATION_ID = "com.uxfront.multica-review";

/** `browser.runtime.sendNativeMessage`, with the types of what the native part takes and gives. */
export type SendNativeMessage = <K extends Operation>(
	application: string,
	message: NativeRequest<K>,
) => Promise<NativeReply<Operations[K]["output"]> | undefined>;

export function createCallNative(sendNativeMessage: SendNativeMessage): CallNative {
	return async (op, input) => {
		try {
			const reply = await sendNativeMessage(APPLICATION_ID, { ...input, op });
			return reply ?? broken("its answer was empty");
		} catch (error) {
			return broken(describeFailure(error).message);
		}
	};
}

function broken(cause: string): NativeFailure {
	return {
		code: "native_part_failed",
		delivery: "unknown",
		message: `The extension's native part didn't answer (${cause}).`,
		ok: false,
	};
}
