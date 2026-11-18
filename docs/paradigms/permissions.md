# Permissions

The CLI acts with the permissions of the user that the [personal access token](profiles.md) belongs to. It adds no permissions of its own: if the user's role on the profile's hub does not allow an action in Amplience Workforce or the Amplience CMS, the command fails with an authentication error (HTTP 401/403 — see [Troubleshooting](../troubleshooting.md)).

## Recommended role

Use a token for a user with the **hub admin** role on the hub the profile points at. Admin can do everything the CLI does, so it is the only role that works for every command, including `hubs export` and `hubs import`.

A lower role is enough when you only use a subset of commands.

## Minimum role per task

Each role includes everything the roles above it in this list can do. The role names and their Workforce capabilities come from Amplience's [Roles](https://amplience.com/developers/docs/concepts/permissions/roles/) documentation.

| Role      | What it allows in the CLI                                                                                                   |
| --------- | --------------------------------------------------------------------------------------------------------------------------- |
| Member    | Read-only: `list` and `get` commands for flows, runs and reviews                                                            |
| Author    | Everything Member can do, plus running and cancelling flows                                                                 |
| Developer | Everything Author can do, plus managing webhooks and extensions (CMS developer permissions) and commerce connections        |
| Admin     | Everything Developer can do, plus creating, editing and deleting flows, brands, audiences, tones, custom templates and AI models; enabling and disabling flows |

In practice:

| Command topic                                          | Read (`list`, `get`, `export`) | Change (`create`, `update`, `delete`, `import`) |
| ------------------------------------------------------ | ------------------------------ | ----------------------------------------------- |
| `flows` (including `flows trigger webhooks`)           | Member                         | Admin to edit, Author to run or cancel          |
| `brands`, `audiences`, `tones`, `custom-templates`, `ai-models` | Admin                  | Admin                                           |
| `extensions`, `webhooks`                               | Developer                      | Developer                                       |
| `hubs export`, `hubs import`                           | Admin                          | Admin                                           |

If a command is rejected with a role below the one listed, raise the user's role on the hub, or use a profile whose token belongs to a more privileged user (`--profile`).

The Amplience roles documentation does not list every Workforce entity under Member or Author. The read column above is the lowest role documented to be sufficient. Use Admin if a read command is rejected.

## Getting a token

1. Confirm the role your user has on the hub with an organization admin or hub admin ([Setting permissions](https://amplience.com/developers/docs/user-guides/manage-accounts/set-permissions/)).
2. In Amplience CMS, choose **Personal Access Tokens** from the **Development** menu, name the token and click **Create token**. Copy it immediately — it cannot be shown again. The token can also be created with the GraphQL Management API; see [Personal access tokens](https://amplience.com/developers/docs/apis/authorization/personal-access-tokens/).
3. Store it as a profile — the token is read from a file or stdin so it never appears in shell history:

   ```sh
   workforce profiles add --name dev --token-file ./token.txt
   ```

4. Check who the token resolves to and which hub it is using:

   ```sh
   workforce whoami
   ```

Things to know about tokens (from Amplience's documentation):

- Organization admins get the token immediately. For other users the request is sent to an organization admin for approval, and the token is only available once approved.
- A token is created per user and per organization, and carries only the permissions of the user that created it. The permissions are checked on every request, so changing the user's role affects existing tokens.
- Tokens do not expire but can be deleted. Each user can have up to 5.

Treat the token like a password. For automation and CI, create a dedicated user with the lowest role that covers your commands, and create the token for that user.
