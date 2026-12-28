// End to end: a real Pi Roam server with this plugin, whose sweep at each start finds the clock moved forward.
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, Workspace, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner as machineOwner,
	type PagePerson,
	type TestServer,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { sweep } from "../sweep.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DAY_MS = 24 * 60 * 60_000;
const realNow = Date.now;

let t: TestServer;
let owner: PagePerson;
let folder: string;
let pi: WorkspaceId;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "pi-roam-archive-cleanup-"));
	// A copy of the plugin alone: a server takes the Pi Roam in this repository's `node_modules` for plugins inside it.
	const plugin = join(folder, "plugin");
	for (const file of await readdir(ROOT))
		if (/^(plugin|package)\.json$|\.ts$/.test(file)) await cp(join(ROOT, file), join(plugin, file));
	t = await testServer({ plugins: [plugin] }, context);
	owner = await machineOwner(t, context);
	pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
});

afterEach(async () => {
	Date.now = realNow;
	const errors = t.errors;
	await t.close(context);
	await rm(folder, { recursive: true, force: true });
	assert.deepEqual(errors, []);
});

function make(kind: "session" | "project", name: string, workspace = pi): Promise<WorkspaceId> {
	return t.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const by = { kind: "person", person: owner.person } as const;
		const made =
			kind === "session"
				? await makeWorkspace(things, SessionWorkspace, { workspace, name, input: {}, by }, ctx)
				: await makeWorkspace(things, Project, { workspace, name, input: { folder }, by }, ctx);
		return made.workspace;
	}, context);
}

async function archive(workspace: WorkspaceId, archived = true, parent = pi): Promise<void> {
	const client = await t.client(owner, context);
	await client.root(async (ctx) => {
		const move = withTicks(await ctx.get(Workspace, { workspace: parent }), "move")!;
		await move.archiveWorkspace({ workspace, archived }, ctx);
	}, context);
}

/** Those of `workspaces` that still exist, archived or not. */
async function left(workspaces: readonly WorkspaceId[]): Promise<readonly WorkspaceId[]> {
	const found = await t.host.root(
		async (ctx) => (await ctx.get(Things, {})).archivedOf({ workspaces: [...workspaces] }, ctx),
		context,
	);
	const ids = new Set(found.map(({ workspace }) => workspace));
	return workspaces.filter((workspace) => ids.has(workspace));
}

async function gone(workspace: WorkspaceId): Promise<void> {
	const end = realNow() + 20_000;
	while ((await left([workspace])).length > 0) {
		if (realNow() > end) throw new Error("the session was not deleted");
		await sleep(50);
	}
}

function sweepIn(days: number): Promise<void> {
	return t.host.root(
		async (ctx) => sweep(t.host, await ctx.get(Things, {}), 30, ctx, realNow() + days * DAY_MS),
		context,
	);
}

/** Restarts the server with its clock `days` ahead. */
async function restartIn(days: number): Promise<void> {
	Date.now = () => realNow() + days * DAY_MS;
	t = await t.restart(context);
}

const configure = (text: string) => writeFile(join(t.dataDir, "drewinglis.archive-cleanup.json"), text);

it("deletes only sessions archived for the whole time", async () => {
	const project = await make("project", "Live project");
	const archivedProject = await make("project", "Archived project");
	const old = await make("session", "Old");
	const oldInside = await make("session", "Old in a project", project);
	const live = await make("session", "Live");
	const restored = await make("session", "Restored");
	const inArchived = await make("session", "In an archived project", archivedProject);
	await archive(old);
	await archive(oldInside, true, project);
	await archive(archivedProject);
	await archive(restored);
	await archive(restored, false);
	const all = [project, archivedProject, old, oldInside, live, restored, inArchived];

	await sweepIn(29.9);
	assert.deepEqual(await left(all), all);
	await sweepIn(30.1);
	assert.deepEqual(await left(all), [project, archivedProject, live, restored, inArchived]);
});

it("reads the archive to its end", async () => {
	const sessions: WorkspaceId[] = [];
	for (let n = 0; n < 55; n++) sessions.push(await make("session", `S${n}`));
	for (const session of sessions) await archive(session);
	await sweepIn(31);
	assert.deepEqual(await left(sessions), []);
});

it("sweeps by itself, after 30 days without a file", async () => {
	const session = await make("session", "S");
	await archive(session);
	await restartIn(31);
	await gone(session);
});

it("takes the time from the file", async () => {
	const session = await make("session", "S");
	await archive(session);
	await configure('{ "days": 2 }');
	await restartIn(3);
	await gone(session);
});

for (const broken of ['{ "days": "90" }', '{ "day": 90 }', '{ "days": '])
	it(`deletes nothing while the file is ${broken}`, async () => {
		const session = await make("session", "S");
		await archive(session);
		await configure(broken);
		await restartIn(100);
		await sleep(3_000);
		assert.deepEqual(await left([session]), [session]);
		// The same loop deletes it once the file is right, so it was the file that held it back.
		await configure('{ "days": 90 }');
		await gone(session);
	});
