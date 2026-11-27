# Security policy

## Reporting a vulnerability

Please **do not** report security vulnerabilities through public GitHub issues, discussions or pull requests.

Report them privately through GitHub instead:

1. Go to the [Security tab](https://github.com/amplience/workforce-cli/security) of this repository.
2. Select **Report a vulnerability**.
3. Fill in the advisory form.

Include as much of the following as you can:

- The CLI version (`workforce --version`), operating system and Node.js version.
- The command, flags and input files involved.
- Steps to reproduce, and what you expected to happen.
- The impact you think the issue has, for example exposure of tokens or secrets in exports, logs or error output.

Redact personal access tokens, profile credentials, secret values and hub data from anything you send.

## What to expect

The maintainers will acknowledge your report, investigate it, and keep you updated through the private advisory. When a fix is released we will publish the advisory and credit you, unless you ask us not to.

## Supported versions

Security fixes are made on the latest release only. Upgrade to the latest version before reporting, and pin versions in CI as described in [Support](support.md).

## Scope

This policy covers the code in this repository. Vulnerabilities in Amplience services themselves (for example the Workforce API) should also be reported here; we will pass them to the right team.
