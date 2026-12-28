// The server's side: the config file, and the loop that sweeps the archive.

import { setTimeout as sleep } from "node:timers/promises";
import { contribute, defineFacet, map, reportError, unknown } from "@earendil-works/pi-roam/v1";
import {
	type ConfigEntryReport,
	ConfigFiles,
	configFile,
	defineConfigFile,
	ServerRuntime,
	Things,
} from "@earendil-works/pi-roam/v1/server";
import { archiveCleanupPlugin } from "./plugin.ts";
import { type Settings, settingsOf } from "./settings.ts";
import { sweep } from "./sweep.ts";

const SWEEPER = archiveCleanupPlugin.id("sweeper");

const SWEEP_EVERY_MS = 60 * 60_000;
const LOOK_FOR_SETTINGS_MS = 1_000;

const SettingsFile = defineConfigFile({
	name: "drewinglis.archive-cleanup.json",
	format: "jsonc",
	schema: map(unknown()),
	display: { "/*": "present" },
	reporters: [SWEEPER],
});

export default defineFacet((host, self) => {
	self.contribute(ConfigFiles, [SettingsFile]);
	contribute(host, SWEEPER, (own) => {
		const file = configFile(own, SettingsFile);
		const runtime = own.registry(ServerRuntime);
		const things = own.get(Things, {});
		/** `undefined` until the file was looked for, and while it doesn't apply: a deletion never runs on a guess. */
		let settings: Settings | undefined;

		own.on(own.follow(file.attach), ({ value: state }) => {
			settings = undefined;
			// The Pi's own file, else the device's.
			const layer = state.layers.pi.kind === "absent" ? "admin" : "pi";
			const found = state.layers[layer];
			const entries: ConfigEntryReport[] = [];
			if (found.kind !== "unreadable") {
				const read = settingsOf(found.kind === "read" ? found.value : {});
				if ("days" in read) {
					settings = read;
					entries.push({ at: "/", layer, status: "applied", text: `deleting after ${read.days} days` });
				} else for (const { at, text } of read) entries.push({ at, layer, status: "not-applied", text });
			}
			file.report({ generation: state.generation, reporter: SWEEPER, entries });
		});

		own.onLive(async (ctx) => {
			const live = () => ctx.abortSignal?.aborted !== true;
			while (live()) {
				const now = settings;
				if (now !== undefined) {
					try {
						await sweep(runtime.value.host, things, now.days, ctx);
					} catch (error) {
						if (live()) reportError("archive-cleanup: a sweep failed", error, ctx);
					}
				}
				const wait = now === undefined ? LOOK_FOR_SETTINGS_MS : SWEEP_EVERY_MS;
				await sleep(wait, undefined, { signal: ctx.abortSignal, ref: false }).catch(() => {});
			}
		});
	});
});
