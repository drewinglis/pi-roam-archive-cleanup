import assert from "node:assert/strict";
import { it } from "node:test";
import { settingsOf } from "../settings.ts";

it("keeps archived sessions for 30 days by default", () => {
	assert.deepEqual(settingsOf({}), { days: 30 });
});

it("takes days from 1 to 3650", () => {
	assert.deepEqual(settingsOf({ days: 1 }), { days: 1 });
	assert.deepEqual(settingsOf({ days: 3650 }), { days: 3650 });
	for (const days of [0, -1, 3651, "30", null, Number.NaN])
		assert.deepEqual(settingsOf({ days }), [{ at: "/days", text: "must be a number from 1 to 3650" }]);
});

it("names every unknown field", () => {
	assert.deepEqual(settingsOf({ day: 3, "a/b": 1 }), [
		{ at: "/day", text: "unknown field" },
		{ at: "/a~1b", text: "unknown field" },
	]);
});
