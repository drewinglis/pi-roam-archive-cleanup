// One pass over the archive, as the machine's owner: the archive list and the deletion are the ones a person's Archive
// and Delete… use, so the owner's role and the device's policy decide here too.

import {
	ArchivedList,
	type Ctx,
	type Host,
	type PiRoamPrincipal,
	type Reference,
	reportError,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";

const DAY_MS = 24 * 60 * 60_000;

type Context = Parameters<Host<PiRoamPrincipal>["root"]>[1];

/** Deletes every session archived `days` or longer before `now`. */
export async function sweep(
	host: Host<PiRoamPrincipal>,
	things: Reference<typeof Things>,
	days: number,
	context: Context,
	now = Date.now(),
): Promise<void> {
	const owner: PiRoamPrincipal = { kind: "person", person: await things.owner({}, context), name: "" };
	await host.root(
		async (ctx) => {
			for (const { workspace, kind, parent, archivedAt } of await archived(await things.pi({}, ctx), ctx)) {
				if (kind !== SessionWorkspace.name || now - archivedAt < days * DAY_MS) continue;
				try {
					// `removeWorkspace` takes a live one too, and a person may have restored it since the list was read.
					const [state] = await things.archivedOf({ workspaces: [workspace] }, ctx);
					if (state?.archived !== true) continue;
					const move = withTicks(await ctx.get(Workspace, { workspace: parent }), "move");
					if (move === undefined) throw new Error("the owner may not delete there");
					await move.removeWorkspace({ workspace }, ctx);
					console.info(
						`archive-cleanup: deleted session ${workspace}, archived ${new Date(archivedAt).toISOString()}`,
					);
				} catch (error) {
					if (ctx.abortSignal?.aborted === true) return;
					reportError(`archive-cleanup: session ${workspace} was not deleted`, error, ctx);
				}
			}
		},
		context,
		{ principal: owner },
	);
}

/** Every row of the archive list below `workspace`; what is inside an archived place is not in it. */
async function archived(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) {
	const paged = await ctx.get(ArchivedList, { workspace, screen: uuidv7() });
	const watch = await paged.list.watch(ctx);
	try {
		let value = paged.list.value;
		while (value.moreAfter) {
			const shown = value;
			await paged.more(ctx);
			value = await until(paged.list, (next) => next !== shown, ctx);
		}
		return value.rows;
	} finally {
		await watch.stop();
	}
}
