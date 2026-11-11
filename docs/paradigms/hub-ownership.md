# Hub ownership

A personal access token can usually reach more than one hub, but a [profile](profiles.md) is assigned to exactly one. Entity ids are global, so the API accepts an id from any hub the token can reach. Every command that **changes** an existing entity by its id therefore checks first that the entity belongs to the profile's hub, to avoid modifying or deleting an entity on a hub you didn't mean to.

## What is checked

| Commands                                                                                                                                      | Checked                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `update` and `delete` for flows, webhooks, extensions, extension instances, extension releases, custom templates, tones, brands and audiences | the entity being updated or deleted (`--id`, or the `id` property of an `--file`)                                      |
| `extensions releases create`                                                                                                                  | the extension the release is created for                                                                               |
| `extensions instances create`                                                                                                                 | the extension (which may also be public or globally managed) and, when given, that the extension release belongs to it |
| `hubs import --dir`                                                                                                                           | when the directory is an import backup, that its `manifest.json` was written for the profile's hub                     |

When the entity isn't on the profile's hub, the command errors before changing anything:

```
Flow "Q29udGVudEZsb3c6MzBjOTIxMGY=" does not exist on the hub assigned to profile "dev"
```

Run the command with `--profile <name>` for the hub the entity belongs to.

Globally-managed entities that another hub publishes (a public extension, an extension shared from another hub, a public custom template) count as "not on this hub", so they can't be updated or deleted from it.

## What is not checked

- **Read commands.** `get` commands (flows, flow runs, webhooks, extensions, extension instances, extension releases, custom templates) and the id filters `flows export --flow-id`, `flows runs list --flow-id`, `flows runs export --flow-id` and `extensions releases list --extension-id` return the entity even when it belongs to another hub the token can reach.
- **References inside the data being written.** Only the entity being changed is checked, not the entities it points to:
  - the brands, tones, audiences, custom templates, webhooks, extensions and releases referenced inside a flow definition (`flows create` / `flows update --flow` or `--file`)
  - the default tone of a brand (`brands create` / `brands update --tone`)
  - the release an instance uses (`extensions instances update --extension-release-id`)
- **Exports with dependencies.** `flows export --flow-id <id> --with-dependencies` for a flow on another hub exports it along with whichever of its dependencies can be found.
- **Imports.** The `import` commands are unchanged: they create entities on the profile's hub and match existing ones there by label, and already skip any item whose references can't be resolved on that hub (see [Import & export](import-export.md)).

Commands that only ever act on the profile's hub (`list`, `create`, `export`, `ai-models enable` / `disable`, `hubs export` / `clean`) need no check, and `flows trigger webhooks` / `profiles webhooks add` already check the webhook's hub.

## Chaining between profiles

Piping one profile's output into a command that changes an entity under another profile is rejected rather than silently changing the first hub:

```sh
# Errors: the flow belongs to the prod hub, but the default profile is dev
workforce flows get --id <id> --profile prod --json | workforce flows update --file - --label "New label"
```

To copy an entity to another hub, use `export` and `import`, which match entities on the target hub by label (see [Import & export](import-export.md)).
