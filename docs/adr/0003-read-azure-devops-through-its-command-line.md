# Read Azure DevOps through its command line

Players whose work lives in Azure DevOps need merged pull requests, checks and **Work items** in the game. Meridian reads them through the player's own signed-in `az` command, as it does GitHub through `gh`, so it stores no token and only runs commands that read.

## Considered Options

- **Read merges from local Git history.** Azure DevOps marks merge commits with "Merged PR" by default, so this needed no sign-in or company approval and worked with any host. It couldn't show checks, open pull requests or work items, and those are what players plan their day from.
- **Ask for a personal access token.** It avoids installing a tool, but Meridian would have to hold a secret, and Microsoft recommends signing in with Microsoft Entra ID.

## Consequences

Each player installs the Azure command-line tool. Azure DevOps Server isn't supported, because the tool's sign-in works only with the cloud service.

Meridian uses the tool's own `az rest --method get` instead of Microsoft's Azure DevOps extension. The extension's general request command can't say who is signed in, and its pull request list can't be limited by completion time. Players have one less thing to install, but someone who signed in to the extension with a personal access token must also run `az login`.
