// The plugin's config file, `drewinglis.archive-cleanup.json`, checked by hand so each problem names its field.

export type Settings = {
	/** How long a session stays archived before it is deleted. */
	readonly days: number;
};

/** A field that keeps the file from applying. */
export type Problem = { readonly at: string; readonly text: string };

const DAYS = 30;

/** The settings `value` (the file's raw object; `{}` without a file) makes, or every problem it has. */
export function settingsOf(value: Readonly<Record<string, unknown>>): Settings | readonly Problem[] {
	const problems: Problem[] = [];
	const { $schema: _schema, days = DAYS, ...unknown } = value;
	for (const key of Object.keys(unknown))
		problems.push({ at: `/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`, text: "unknown field" });
	if (typeof days !== "number" || !(days >= 1 && days <= 3650))
		problems.push({ at: "/days", text: "must be a number from 1 to 3650" });
	return problems.length > 0 ? problems : { days: days as number };
}
