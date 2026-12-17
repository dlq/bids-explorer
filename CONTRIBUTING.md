# Contributing to BIDS Explorer

BIDS Explorer is for neuroimaging practitioners exploring studies locally and over SSH. Keep navigation readable, source provenance accessible and dataset access read-only. Ordinary exploration must not rename files, rewrite metadata or run validation fixes.

We welcome neuroimaging expertise, usability feedback, documentation corrections, small public/synthetic examples, tests and code. You do not need to be a programmer to contribute. Please follow our [code of conduct](CODE_OF_CONDUCT.md); [SUPPORT.md](SUPPORT.md) explains where to ask questions or report problems.

## Find a useful first task

Try a walkthrough and tell us where it was confusing, suggest a clearer label with an example, or help reproduce a reported problem. For a small implementation task, see [good first issues](https://github.com/dlq/bids-explorer/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) and [help wanted](https://github.com/dlq/bids-explorer/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22). Starter issues name the relevant files, expected result and checks.

Before starting, check the issue comments and [open pull requests](https://github.com/dlq/bids-explorer/pulls) for work in progress. A short comment like “I’d like to try this. Is anyone working on it?” helps us avoid duplicate work. If nothing fits, [tell us what interests you](https://github.com/dlq/bids-explorer/issues/54). Questions about setup, modules and tests are welcome.

## Report a problem or propose a change

[Report a bug or suggest an improvement](https://github.com/dlq/bids-explorer/issues/new/choose). Tell us what you tried, what you expected and what happened. For the extension, include the VS Code and extension versions and source format. For the browser demo or a portal, include the browser version and build or commit if known. A small synthetic example helps. Remove participant identifiers, private paths, credentials and sensitive metadata from logs and screenshots.

For suspected vulnerabilities, follow [SECURITY.md](SECURITY.md) and use private reporting instead of a public issue.

## Planning a feature

For planned work, keep direction and release themes in [PLANS.md](PLANS.md), and put the specific problem, acceptance criteria or research deliverable, dependencies and progress in a GitHub issue. Check existing issues before creating one and link it to the relevant plan theme. Record findings in RESEARCH.md and link the implementation PR back to its issue. An open issue is not a scheduled release commitment.

## Develop and test

New to the code? Start with [Your first code contribution](docs/FIRST_CONTRIBUTION.md): run the synthetic study and a focused label test without a server or private data. Use [Where to change what](docs/CODE_MAP.md) to find the implementation and tests, and [Source and result contracts](docs/CONTRACTS.md) for examples of identity, revisions, coverage and cancellation.

Read [PROJECT.md](PROJECT.md) for the short project context. Before implementing a feature, read its scope in [PLANS.md](PLANS.md), its issue and the relevant exploration in [RESEARCH.md](RESEARCH.md). Follow [development setup](docs/DEVELOPMENT.md), [TESTING.md](TESTING.md) and [SECURITY.md](SECURITY.md). Use the Node version in `.nvmrc` and install locked dependencies with `npm ci`.

Use the [cross-target requirements](docs/REQUIREMENTS.md#verification-by-change-scope) to select checks. Extension code changes require `npm run check`, `npm run test:integration` and `npm run security`; shared behavior changes also require the affected web tests. Add meaningful regression tests and preserve the per-file coverage gate. Use `npm run format` and `npm run lint:fix` for formatting and lint fixes. Keep SSH/private-data tests opt-in and keep datasets, credentials and caches outside the repository.

Open a pull request using the repository template, with the problem, resulting behavior and verification performed. Record notable user-visible changes under Unreleased in [CHANGELOG.md](CHANGELOG.md). Do not bump versions or move release tags for routine changes. Preserve imported benchmark evidence verbatim.

## What to expect during review

Draft pull requests and work in progress are welcome. State the issue or problem, what is ready for review, and where you need help. A small focused change is easier to discuss than several unrelated improvements. For documentation or reproduction-only contributions, describe what you checked; you do not need to invent a code test.

Review considers the neuroimaging workflow, clarity and accessibility, source identity and read-only guarantees, bounded work and cancellation, and meaningful tests for changed behavior. Explain checks you could not run, including platform or setup constraints, rather than claiming they passed. Reviewers should explain the reason for requested changes and distinguish required fixes from optional suggestions.

There is no guaranteed review turnaround. If feedback is unclear, ask for an example or explanation. Respectful disagreement is welcome, and review should address the change rather than the contributor. Maintainers make the final scope and merge decisions; a contribution does not need to be large to be useful.

## License

BIDS Explorer uses the [MIT license](LICENSE). Contributions intended for inclusion in the project are submitted under the same license. Only contribute material you have permission to license this way. Bundled dependencies retain their own licenses; see [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

## Cite the software

[CITATION.cff](CITATION.cff) records the author, version, license and repository URL. Update its version and release date during an authorized release. Do not invent an ORCID, publication or DOI.
