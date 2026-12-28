# Archive cleanup

A Pi Roam plugin (`drewinglis.archive-cleanup`) that deletes sessions once they have been archived for 30 days, or for a
time you set. Pi Roam itself keeps them until someone deletes them.

**Deleting is for good.** The session's transcripts and data go, as with **Delete…** in the Archive. Restore a session
before its time is up to keep it; archiving it again starts the time over.

It checks when Pi starts and every hour after that. The first check also covers sessions archived before the plugin was
installed, so set a longer time first if you want to keep some of them.

## Settings

`drewinglis.archive-cleanup.json`, beside Pi's `pi.json`:

```json
{ "days": 90 }
```

`days` is a number from 1 to 3650. Without the file it is 30. A change counts from the next check, up to an hour later.

While the file has a mistake in it, nothing is deleted. `pi-roam config` shows what is wrong.

## Limits

- **Only sessions archived on their own.** An archived project is kept, with everything in it. If you restore the
  project, a session in it that had been archived separately counts again, from when it was archived.
- **Only what the machine's owner may delete.** Another person's Private session is kept.
- **Scratch folders stay on disk**, as they do when you delete a session by hand.
- **There is no warning before a deletion.** The server's log has a line for each one, with the session's id.

## Install

```sh
pi-roam plugin install git:github.com/drewinglis/pi-roam-archive-cleanup
```

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```

`npm test` starts a real Pi Roam server and moves its clock forward.

On NixOS, npm's Biome binary doesn't run: set `BIOME_BINARY` to Biome's static `musl` build.

## License

[MIT](LICENSE)
