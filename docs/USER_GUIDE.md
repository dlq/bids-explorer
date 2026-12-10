# BIDS Explorer user guide

Follow the [Everyday workflows](EVERYDAY_WORKFLOWS.md) for worked examples of participant lookup, Availability and scan inspection.

Browse a neuroimaging study by participant, session and modality in VS Code. Open NIfTI images, check acquisition metadata and find participants with the data or processing outputs you need. BIDS Explorer reads datasets on your computer or over Remote SSH and leaves the dataset files unchanged.

## Open a study

1. In desktop VS Code 1.96 or newer, install [BIDS Explorer](https://marketplace.visualstudio.com/items?itemName=MCIN-dlq.bids-explorer) from the Extensions view. Alternatively, use **Extensions: Install from VSIX** with the package from the [latest GitHub release](https://github.com/dlq/bids-explorer/releases/latest).
2. Open a study folder you trust. For a study on a server, connect with VS Code Remote SSH, then open the study folder on that server and install BIDS Explorer on the connected host.
3. In the **Explorer** sidebar, expand **BIDS**. A folder with a root-level `dataset_description.json` appears automatically. If it doesn’t appear, use **Add Dataset** and select the folder.
4. Expand a participant, then a session if present and a modality. Click a file to open its preview. The regular **File Explorer** still shows the physical folder layout.

Matching multi-echo images share an acquisition branch with ordered **Echo** children. **Run**, **Acquisition**, **Phase encoding** and other readable labels preserve the distinctions between scans. Expand an echo for its image and metadata; original filenames remain in source details.

Anatomical scans can also form **Variable flip angle**, **Inversion recovery T1** and **Magnetization transfer ratio** groups. Expand a group for its variants, then open an image or **Acquisition metadata**. Flip/inversion indices identify variants; use metadata for recorded angles or inversion times.

To follow a recorded field-map relationship, right-click a NIfTI acquisition and choose **Show Field-map Links**. Choose a relationship, then the exact scan source to open. Missing or unchecked links are explained; no correction or validation runs. See [relationships and collection limits](EXPLORER_REFERENCE.md#recorded-field-map-links).

Images open in four quadrants: axial, coronal, sagittal and a 3D cutaway view facing the removed corner. For image information and viewing controls, choose **Image controls** in the built-in viewer. The native **Imaging** view follows your selected image, with scan parameters above viewing controls. It shows TE in milliseconds, keeps voxel-position buttons under **Position and voxel value**, and offers **Volume** navigation for 4D images. To put it on the right, right-click the **Imaging** activity icon and choose **Move To → Secondary Side Bar**. VS Code remembers the placement.

Choose **Lightbox** to compare slices, **Crosshair cutaway** to inspect inside the 3D volume, or **Save screenshot** to export the displayed view as a PNG. For coordinate entry, slice orientation and step-by-step instructions, see [Inspect images and diffusion gradients](EVERYDAY_WORKFLOWS.md#inspect-images-and-diffusion-gradients).

For a 4D image, use **Play**, **Pause** and **Playback speed** after loading completes. The **Volume** slider follows playback. **Signal at crosshair** shows the selected voxel across the run, with a marker for the current volume. Moving the slider or selecting a point on the plot pauses playback.

For a first server connection, follow the [Remote SSH walkthrough](REMOTE_SSH.md), including MFA prompts and installing BIDS Explorer on the connected host.

## Find what you need

| If you want to…                                                  | In BIDS Explorer                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| See the study name, BIDS version and authors                     | Open `dataset_description.json`. If a collection has several descriptions, open the grouped entry to compare them.                                                                                                                                                                                                                                     |
| Read acquisition parameters for a scan                           | Right-click the image and choose **Inspect Metadata and Related Files**. This shows the applicable values and where they came from, including inherited metadata. Opening a JSON file directly shows what that file records.                                                                                                                           |
| Check participant attributes, session information or task timing | Open the relevant `participants.tsv`, `*_sessions.tsv`, `*_scans.tsv` or `*_events.tsv`. Use **Filter rows** and expand a column in **Column dictionary** to see recorded definitions when available. Event onset and duration are shown in seconds.                                                                                                   |
| See an image or diffusion gradient scheme                        | Click a NIfTI image to use the built-in viewer, or click a `.bval` or `.bvec` file to inspect its gradient pair. Use **Open Image With** if you prefer another installed editor.                                                                                                                                                                       |
| Compare raw data and processing outputs                          | Expand a session’s **Derivatives** branch to browse matching processing pipelines. Outputs without a session appear under **Derivatives without a session** at participant level. For a cohort, right-click the dataset and choose **Show Participant Availability**. Select the sessions or derivative outputs you need and choose **Apply filters**. |
| Read the dataset’s release notes                                 | Open `CHANGES`. The preview follows the file’s order and shows its recorded versions and dates.                                                                                                                                                                                                                                                        |

For a large **Participants** table, enter text and choose **Apply filter**. The preview reports rows checked, matches and file coverage. Choose **Cancel scan** to stop. An incomplete scan can miss matches farther down the file. Use **Availability** for session and processing-output coverage.

For tables inside an archive, the column dictionary comes from a JSON file next to the table in that archive. To inspect metadata inherited from other locations or sources, use **Inspect Metadata and Related Files** on the table.

A preview’s **Open original** action opens the source in the regular editor. Use **Reload snapshot** if the file has changed. In the availability grid, **Missing** means the inspected branch contained no matching data. **Not checked** means coverage is incomplete.

## Inspect an EEG recording

In **BIDS**, expand the participant and **EEG**, then select an **EDF recording**. Ordinary EDF and continuous EDF+ with a known duration open to a ten-second waveform preview. Expand **Choose channels**, select the signals you need, and choose **Apply channels and time window**. The preview shows up to eight channels at once.

Compatible EEG traces share a µV display scale. **Larger amplitude** and **Smaller amplitude** change display gain; **Fit amplitude** refits the current window. The range otherwise stays fixed when you move through time. Source samples and recorded reference remain unchanged. ECG and other signal types keep separate scales, and **Separate channels** displays individual source-unit traces.

Use **Previous window**, **Next window**, or **Start (s)** and **Duration (s)** to inspect another interval. With an applicable `events.tsv`, each named event has a **Go to event** action; its interval aligns with the waveform time axis. **Shade BIDS events** toggles the trace overlay. Expand **Events** to filter the checked event rows. Applicable `channels.tsv` supplies recorded channel type/status and reference; a recorded bad status is displayed without hiding the channel or assessing signal quality. When several physical tables match, choose the intended **Channels source** or **Events source**.

The viewer checks only the displayed interval. Archive reads have a 16 MiB member-prefix budget, so a late window can be unavailable even when an early window opens; this is a reader limit, not evidence that the recording is missing. Discontinuous or unknown-duration EDF files keep technical summaries. Other EEG/MEG formats, EDF+ annotation decoding, filtering and rereferencing are outside this release. See the [recording reference](EXPLORER_REFERENCE.md#edf-recording-previews) for exact limits.

## Browse archived studies

BIDS Explorer supports ZIP, tar and gzip tarballs, and SquashFS images with supported compression. Open or add the containing folder to browse archives alongside ordinary files. When sources contribute to the same study, the tree groups recognizable content by participant and session. Where sources disagree, you can inspect the original files separately.

Use **Browse SquashFS Image** on an individual image. Large collections may take time to index, and archived NIfTI files are prepared before the viewer opens. For a 4D NIfTI, the built-in viewer can show the first frame while the remaining frames load. Reopening an image reveals its existing viewer. Empty image placeholders show a clear explanation instead of starting a load.

The logical tree displays participant and session labels without their `sub-` and `ses-` prefixes. Within participant/session branches, file labels also omit matching identifiers and known extensions: for example, **BOLD** with **task rest · run 01 · NIfTI image** beside it. Recognized BIDS suffixes become readable content labels such as **T1-weighted**, **Diffusion** and **Events**; unfamiliar suffixes remain verbatim. Readable types distinguish images, JSON metadata, tables, b-values and b-vectors. Full filenames remain in tooltips and source details; ambiguous entries keep their filenames. Source files and metadata retain the complete identifiers.

Expand an acquisition to reach its **Image**, **Acquisition metadata**, and matching original JSON, events or diffusion-gradient files. Clicking the acquisition still opens its image. Shared resources and uncertain matches stay separately accessible. Acquisition metadata includes inherited values and explains incomplete coverage. Metadata and other file entries appear before subtrees at every level; acquisitions count as subtrees. Readable modality names and numeric run sorting make scans easier to compare.

Expanded acquisitions can show recorded TR, TE and duration after a background metadata read. These summaries do not infer missing values or read image voxels.

## Keyboard and display

The study tree uses VS Code’s arrow-key navigation. **Enter** opens the selected file, and **Shift+F10** opens its actions. Use **Tab** to reach filters and expandable definitions in previews. In a loaded 4D image, the **Volume** control accepts arrow keys. Expand **Position and voxel value** in the Imaging sidebar and use the X, Y and Z buttons to move the crosshair one voxel at a time. Tab into a table’s scrolling region and use arrow keys to reveal additional columns.

Previews follow the VS Code theme. Representative keyboard and VoiceOver workflows have been checked on macOS; see [USABILITY.md](USABILITY.md) for the tested scope.

## More help

Browsing is read-only. Saving changes in a regular editor is a separate action. For supported archive formats, large-file limits, and linking raw and derivative datasets stored separately, see [EXPLORER_REFERENCE.md](EXPLORER_REFERENCE.md) and [COMPATIBILITY.md](COMPATIBILITY.md) in the source checkout. For code contributions, start with [the contributor walkthrough](FIRST_CONTRIBUTION.md).

## Source and feedback

Source code and issue tracking are at [dlq/bids-explorer](https://github.com/dlq/bids-explorer). See [CONTRIBUTING.md](../CONTRIBUTING.md) to contribute and [SECURITY.md](../SECURITY.md) for private vulnerability reporting. BIDS Explorer is available under the [MIT license](../LICENSE). The browser component is a separate experimental build; see [the documentation index](README.md).

New users can start with the [five-minute public-data walkthrough](QUICKSTART.md). Use [Troubleshooting](TROUBLESHOOTING.md) for setup and recovery, and [citation metadata](../CITATION.cff) to acknowledge the software version used in research.
