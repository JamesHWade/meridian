# A project is its host and its path

A name such as `team/port` can exist on GitHub and Azure DevOps at once, so each project's identity now starts with its host: `github.com/team/port` or `dev.azure.com/org/project/repo`. Saves keep using the folder name as the project's id, because renaming ids would mean rewriting every save and journal. `.private/projects.json` records which identity each id belongs to, and an id never passes to a project on another host.

`repo` still means GitHub's `owner/name` and stays empty for every other host, so older saves, journals and links work unchanged.

## Considered Options

- **Use the identity as the id.** It is simpler, but every save, journal entry and portfolio file would need rewriting, and local projects have no identity.
- **Keep ids from folder order alone.** This needed no new file, but a new checkout that sorted first took an existing project's id and its progress.
- **Carry progress along when `origin` moves to another host.** It suits a team that migrates, but looks the same as deleting one checkout and cloning another into its folder. Guessing wrong would mix two projects, so the city starts fresh and the old progress waits in the save.

## Consequences

Losing `projects.json` loses no progress by itself, but folders that share a name fall back to folder order. A player who migrates a project between hosts starts a new city.
