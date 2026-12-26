import type {
	NativeFailure,
	NativeReply,
	NativeRequest,
	Operation,
	Operations,
} from "../../src/background/native.js";
import type { Label } from "../../src/shared/messages.js";

type Post = NativeRequest<"sendMessage">;

type Answers = {
	[K in Operation]: (input: Operations[K]["input"]) => NativeReply<Operations[K]["output"]>;
};

export const STUDIO = {
	agents: [{ id: "agent-1", name: "Triager" }],
	id: "workspace-1",
	name: "Studio",
	projects: [{ id: "project-1", name: "Website" }],
};
export const LAB = {
	agents: [{ id: "agent-2", name: "Tester" }],
	id: "workspace-2",
	name: "Lab",
	projects: [{ id: "project-2", name: "Prototype" }],
};

export const UNREACHABLE: NativeFailure = {
	code: "server_unreachable",
	delivery: "refused",
	message: "Multica can't be reached.",
	ok: false,
};
export const ANSWER_LOST: NativeFailure = {
	code: "answer_lost",
	delivery: "unknown",
	message: "Multica didn't answer in time.",
	ok: false,
};

export const BUG: Label = { color: "#dc2626", id: "label-1", name: "bug" };
export const AUTOMERGE: Label = { color: "#16a34a", id: "label-2", name: "automerge" };
export const IDEA: Label = { color: "#2563eb", id: "label-3", name: "idea" };

const NOTHING = () => {};

export function answered(status: number): NativeFailure {
	return {
		code: "server_refused",
		delivery: status < 500 ? "refused" : "unknown",
		message: `Multica answered ${status}.`,
		ok: false,
		status,
	};
}

/**
 * Stands in for the native part with Multica behind it. As Multica does, it keeps one message for each
 * submission id, and answers a repeat with the first result.
 */
export class FakeMultica {
	/** Every request, in order. */
	readonly requests: Array<NativeRequest> = [];
	/** The reviews Multica holds, by submission id. */
	readonly held = new Map<string, Post>();
	/** The failure for the next requests of an operation, instead of doing them. */
	readonly failures = new Map<NativeRequest["op"], NativeFailure>();
	/** Accepts the next post, then loses the answer. */
	losesAnswer = false;
	/** Keeps the next posts without their screenshots. */
	dropsAttachments = false;
	/** Lists no projects and no agents. */
	isEmpty = false;
	/** What Studio's agent is called, which a test can change. */
	studioAgentName = "Triager";
	/** The issue labels of each workspace, which a test can change. */
	readonly labels = new Map([
		[STUDIO.id, [BUG, AUTOMERGE]],
		[LAB.id, [IDEA]],
	]);
	/** Runs before each request is answered. */
	beforeAnswer: (request: NativeRequest) => Promise<void> | void = () => {};
	private created = 0;

	/** Holds back the answers to some requests, and returns a function that lets them go. */
	hold(isHeld: (request: NativeRequest) => boolean): () => void {
		let letGo = NOTHING;
		const released = new Promise<void>((resolve) => {
			letGo = resolve;
		});
		this.beforeAnswer = (request) => (isHeld(request) ? released : undefined);
		return letGo;
	}

	requestsFor<K extends Operation>(op: K): Array<Extract<NativeRequest, { op: K }>> {
		return this.requests.filter(
			(request): request is Extract<NativeRequest, { op: K }> => request.op === op,
		);
	}

	/** `browser.runtime.sendNativeMessage`. A reply crosses as a copy, as it does in Safari. */
	readonly sendNativeMessage = async <K extends Operation>(
		_application: string,
		message: NativeRequest<K>,
	): Promise<NativeReply<Operations[K]["output"]>> => {
		if (isRequest(message)) {
			this.requests.push(message);
			await this.beforeAnswer(message);
		}
		return this.failures.get(message.op) ?? structuredClone(this.answers[message.op](message));
	};

	private readonly answers: Answers = {
		createChat: () => {
			const chatId = this.nextId("chat");
			return {
				ok: true,
				value: { chatId, url: `https://app.example/studio/chat?session=${chatId}` },
			};
		},
		labels: ({ workspaceId }) => ({ ok: true, value: this.labels.get(workspaceId) ?? [] }),
		sendMessage: (post) => this.accept({ ...post, op: "sendMessage" }),
		targets: ({ workspaceId }) => {
			if (this.isEmpty) {
				return { ok: true, value: { agents: [], projects: [] } };
			}
			const { agents, projects } = workspaceId === STUDIO.id ? STUDIO : LAB;
			const [agent] = agents;
			const isNamedHere = agent !== undefined && workspaceId === STUDIO.id;
			return {
				ok: true,
				value: {
					agents: isNamedHere ? [{ ...agent, name: this.studioAgentName }] : agents,
					projects,
				},
			};
		},
		upload: () => ({ ok: true, value: { attachmentId: this.nextId("image") } }),
		workspaces: () => ({ ok: true, value: [STUDIO, LAB].map(({ id, name }) => ({ id, name })) }),
	};

	private accept(post: Post): NativeReply<Operations["sendMessage"]["output"]> {
		const first = this.held.get(post.submissionId);
		if (first && JSON.stringify(first) !== JSON.stringify(post)) {
			return answered(409);
		}
		this.held.set(post.submissionId, post);
		if (this.losesAnswer) {
			this.losesAnswer = false;
			return ANSWER_LOST;
		}
		return { ok: true, value: { attachmentIds: this.dropsAttachments ? [] : post.attachmentIds } };
	}

	private nextId(kind: string): string {
		this.created += 1;
		return `${kind}-${this.created}`;
	}
}

/** Tells the compiler that a request for one operation is one of the requests. */
function isRequest(message: { op: Operation }): message is NativeRequest {
	return "op" in message;
}
