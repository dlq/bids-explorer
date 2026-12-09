# Getting help with BIDS Explorer

Questions, first impressions and reports of confusing behavior are welcome. You do not need to know how the code works or finish a walkthrough before asking for help.

## Choose a starting point

| What you need                                       | Where to go                                                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Try the published VS Code extension                 | [Five-minute Quickstart](docs/QUICKSTART.md), then [Everyday workflows](docs/EVERYDAY_WORKFLOWS.md).                                                                            |
| Connect to a study over SSH                         | [Remote SSH walkthrough](docs/REMOTE_SSH.md).                                                                                                                                   |
| Try the experimental web component                  | [Start here and feedback (#54)](https://github.com/dlq/bids-explorer/issues/54) and the [web guide](prototype/README.md). It has different setup and limits from the extension. |
| Resolve an installation, archive or viewer problem  | [Troubleshooting](docs/TROUBLESHOOTING.md). If that does not help, ask in [#54](https://github.com/dlq/bids-explorer/issues/54).                                                |
| Ask a question or share workflow impressions        | Comment in [#54](https://github.com/dlq/bids-explorer/issues/54). A short description of what you tried is enough.                                                              |
| Report a reproducible bug                           | Use the [problem report form](https://github.com/dlq/bids-explorer/issues/new?template=bug_report.yml).                                                                         |
| Suggest a specific improvement                      | Use the [improvement form](https://github.com/dlq/bids-explorer/issues/new?template=feature_request.yml); explain the neuroimaging task you want to make easier.                |
| Help with feedback, documentation, examples or code | [CONTRIBUTING.md](CONTRIBUTING.md), including the [first-contribution walkthrough](docs/FIRST_CONTRIBUTION.md).                                                                 |
| Report a suspected security vulnerability           | Follow [SECURITY.md](SECURITY.md) and use [private vulnerability reporting](https://github.com/dlq/bids-explorer/security/advisories/new).                                      |
| Report a community conduct concern                  | Follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).                                                                                                                                |

Questions and general feedback currently use Issues; GitHub Discussions is not enabled. There is no guaranteed response time. If a report needs more information, we will explain what would help; an incomplete first report is still welcome.

The private community conduct contact is Darcy Quesnel at [darcy.quesnel@mcin.ca](mailto:darcy.quesnel@mcin.ca). Keep ordinary technical questions in the public help routes above so others can benefit from the answer; vulnerability reports use the separate security route.

## What helps us reproduce a problem

Tell us what you wanted to do, what happened instead, and which version you used. For the extension, include the extension and VS Code versions and whether the data are local or over SSH. For the browser component, include the source commit/build, browser and version, and whether it is the local demo or a portal embedding. Include the operating system and source format where relevant.

A tiny synthetic example or a public dataset link is more useful than a large data upload. You can start with steps and an error excerpt; research data are not required. Use a separate issue for each reproducible problem, linking the original feedback thread if useful.

Before posting, remove participant identifiers, private study paths, credentials and sensitive metadata from screenshots, logs and examples. Do not upload private datasets or authentication prompts. If you cannot safely share an example, say so and describe the layout without identifying participants.
