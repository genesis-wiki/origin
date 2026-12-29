# Use the guides from an agent

Resolve a user request to a local guide, select the right reader and check the outcome before taking another action.

## Load only what the task needs

The Markdown and indexes live in the same documentation directory. No server or remote search is needed. Use `llms.txt` for a short, grouped table of contents, or parse `manifest.json` to retrieve the pages in order. In schema version 1, each page has an `id`, relative `path`, `section`, `title` and `summary`. The entry page has ID `index`; page IDs are not commands.

For example, from the documentation directory, this Python 3 block prints the page for receiving an export. Change the requested ID to read another page.

```python
import json
from pathlib import Path

root = Path.cwd()
manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
if manifest["schemaVersion"] != 1:
    raise ValueError("Unsupported documentation schema")
pages = {page["id"]: page for page in manifest["pages"]}
selected = pages["histories/handoff"]
print((root / selected["path"]).read_text(encoding="utf-8"))
```

For a package or executable, search `catalog.json` by module-relative `directory` in `packages`. Follow the entry's `docs.id` into the manifest when present. Resolve the Markdown path relative to the documentation root, **not** to the source directory. Relative links inside an article start at that article's directory. Source paths written as code start at the module root unless stated otherwise.

For example, to locate a library from its Go import path, use the same `root`, `pages` and `json` as above:

```python
catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8"))
if catalog["schemaVersion"] != 1:
    raise ValueError("Unsupported source catalog")
module = catalog["source"]["module"]
wanted = module + "/world/earth/grid"
row = next(r for r in catalog["packages"]
           if r["directory"] == wanted.removeprefix(module + "/"))
if row["kind"] != "package" or row["visibility"] != "external" or not row["docs"]:
    raise ValueError("No public package guide for this entry")
guide = row["docs"]
print(pages[guide["id"]]["path"], guide.get("anchor", ""))
```

This Python 3.9+ lookup should return the temperature comparison guide and its SOLIII library heading. `docs` can be null for internal implementation entries. A page can explain a whole family of related packages.

The catalog describes source, not an installation. A directory named `cmd` can contain a helper for another program. Check `constrainedFiles`, `goDiscoveryIgnored` and the matching source before suggesting a build. The catalog's `sourceDigest` covers the module definition and inventoried Go files, **not** every asset in a release. It is not a publisher signature. Do not infer a download URL from a module identifier.

## Decide which operation is authorized

| Request | First action | Do not substitute |
| --- | --- | --- |
| “Can you verify this run?” | Identify the writer, history name, expected head, digest and rule revision. [Check the incoming copy](../histories/handoff.md). | A new run, a screenshot or just one branch of a multi-history export. |
| “What did it see then?” | Read the existing history with the appropriate reader. For an installed Catchment history use `show --at`. | Advancing the world or overwriting its state. |
| “What if it chose differently?” | [Fork a comparison](../histories/branch-and-compare.md) at the last unchanged step. | Editing the journal to change the result. |
| “Can I use this in my program?” | [Choose an interface](../runtime/interfaces.md) by what must persist and who owns effects. | Starting a server for an in-memory calculation. |

An installed world, a standalone host, an older ledger and a task file are different inputs. If the writer is unknown, [identify the format](../histories/migrate-and-replay.md) first. Reading a journal can execute rule code. A request to check a history does not grant permission to compile unknown code, contact a provider or continue a live run.

## Interpret a command as a stream

For the [first run](first-run.md), pass `--json` to `origin-world` and read one complete JSON object at a time. Preserve the process exit status separately. Do not stop at the first successful row.

1. **Classify the operation.** A `step` is progress. When advancing to a target, check for a terminal `end` with the expected step and reason. A short stream or an `error` calls for a read of the committed head before any retry.
2. **Check the record.** For an installed Catchment history, use a separate `show` process. Require a successful exit and a `view` with `ok: true` and `verified: true`. Compare the whole-history `head` and `digest` with the expected values when supplied. For a selected earlier view, also compare `step` with the requested step.
3. **Interpret the action.** A verified view can contain `state.outcome: "denied"`. That is a decision by the world, not a failed read or permission to retry. By contrast, `ok: false` and `code: "invalid"` describe a rejected command. Branch on structured fields, not diagnostic wording.

For HTTP, [read the entire response](../runtime/loopback-http.md) even after a successful status. For a native host, use that host's own completion and verification contract. The three cases above are not a universal JSON schema.

## Report the smallest useful evidence

Name the implementation, operation, world and history. Report the requested and observed step, the verified head, the digest and the action outcome when relevant. For a comparison, state what changed and what was held constant. Record a mismatch explicitly rather than replacing the expected value with the observed one.

If a sender provides no independent reference, report that the record **replays locally**, not that it matches the sender's intended result. Keep private paths, raw journals and local access tokens out of a shared summary.

[Back to the documentation](../README.md)
