# Bind an external verdict to an exact Oh submission

Run your own validator on an ordinary filing, then use `--check-input` to reject an approval whose report names different inputs. A filing here is an Oh submission in a local materials volume, **not** a Git commit or a working tree. For the human claim and review steps, see [Review what was actually filed](../tools/oh.md#review-what-was-actually-filed).

## Select the filing, then extract its bytes

The operator supplies the authorized original writable volume and task ID. The submitter uses their own `task.claimRef` to file and gives the reviewer the volume, task ID and full `task.submissionRef` from the pending view. A claim reference and a selection ticket are not review tickets. The reviewer uses their own declared seat and a different model family from the submitter. Pass the task ID and **submission** ticket to your validator as run context; it needs no claim or write permission.

In PowerShell, let `$ohExe` be the absolute path to the matching trusted executable, `$volume` the authorized volume, and `$taskId` and `$ticket` the handed-off identifiers. Do not discover the ticket by guessing from the content. A replacement can have identical bytes and a different ticket.

```powershell
$local = @('--ledger', $volume, '--material')
$pendingRaw = & $ohExe @local resident pending-review "--id=$taskId" "--submission=$ticket"
if ($LASTEXITCODE -ne 0) { throw 'Stop: could not confirm the exact pending filing.' }
$pending = $pendingRaw | ConvertFrom-Json
if ($pending.task.task -cne $taskId -or $pending.task.submissionRef -cne $ticket -or
    $pending.reviewGuide.mode -cne 'external' -or
    $pending.reviewGuide.inputMatchOption -cne '--check-input') {
    throw 'Stop: this packet does not select the ordinary input-match route.'
}

$originalFile = Read-Host 'New absolute path for the extracted original'
$bodyFile = Read-Host 'New absolute path for the extracted body'
$originalHash = $pending.submissionMaterial.originalSha256
& $ohExe @local resident extract "--id=$taskId" --kind original "--ref=$originalHash" "--out=$originalFile"
if ($LASTEXITCODE -ne 0) { throw 'Stop: original extraction did not confirm.' }
& $ohExe @local resident extract "--id=$taskId" --kind body "--submission=$ticket" "--out=$bodyFile"
if ($LASTEXITCODE -ne 0) { throw 'Stop: body extraction did not confirm.' }
```

These are the packet's `reviewGuide.takeOriginalCommand` and `reviewGuide.takeBodyCommand` in variable form. Choose different new files outside the volume. The original uses its content digest; the pending body uses the ticket, **not** `submissionMaterial.bodySha256`. Don't copy text from displayed JSON or re-save the extracted bytes in an editor.

## Emit the report and file the decision

Have the validator hash the exact original and body bytes it reads for its checks, before any text normalization. Compare those hashes independently with `submissionMaterial.originalSha256` and `submissionMaterial.bodySha256`; don't have the validator echo hashes borrowed from the packet. Capture stdout directly as bytes in a regular file, with diagnostics separate, and save the process's actual exit code. `--stdout` expects the file path, not JSON text. The file must be at most 2 MiB and consist of one UTF-8 JSON object without a BOM; no banners, arrays, multiple objects, or text wrappers. Preserve even its whitespace as emitted.

For approval, Oh requires exit **0** and these top-level report fields:

| Field | Required shape and meaning |
| --- | --- |
| `taskId` | String exactly equal to `task.task`, not the question wording. |
| `submissionRef` | String exactly equal to the selected full `task.submissionRef`, 64 lowercase hexadecimal characters. |
| `originalSha256`, `bodySha256` | Two lowercase 64-hex SHA-256 strings, each matching the corresponding bound bytes. Neither identifies the filing. |
| `verifierSha256` | A lowercase 64-hex SHA-256 string. Report the verifier you actually used; Oh checks the spelling of the digest, not its provenance. |
| `engineSha256` | Optional; if present, the same digest format, not null. |
| `ok` | JSON boolean `true`, not a quoted string. |
| `checks` | A nonempty array of strings naming assertions; no empty or whitespace-only name. Oh does not check their uniqueness or meaning. |

Use the exact casing once per recognized field; a duplicate or case alias makes that field ambiguous. Extra unrecognized fields may be carried but are not interpreted by this gate.

After independently reaching a positive verdict, set `$reviewer` and `$reviewFamily` to your declared identities, `$exitCode` and `$stdoutFile` to the captured run, and `$reason` to your actual nonblank review reason:

```powershell
& $ohExe --write-receipt @local resident review "--id=$taskId" "--submission=$ticket" "--by=$reviewer" "--family=$reviewFamily" "--exit=$exitCode" "--stdout=$stdoutFile" "--reason=$reason" --check-input --approve
```

A nonzero validator exit cannot pass. If the actual result warrants a negative decision on this filing, use `--reject` instead of `--approve`, with the actual exit code and original JSON stdout. The input-match approval gate need not pass for rejection; omit `--check-input` on that route. A rejected verdict means the filing did not earn approval, not that its claim was disproved. If the process never emitted a valid report object, don't invent one to force a verdict.

## Recover without repeating the work

- **Stale ticket or changed prerequisite:** stop; don't substitute the latest ticket, even if the body digest matches. Reopen the authorized pending packet and check the new filing before running or approving anything. A verdict on the earlier filing is not a verdict on its replacement.
- **Byte drift:** compare the extracted files and the bytes hashed by the validator with the exact packet hashes. Use the original capture if it already matches; do not fix up stdout, normalize line endings, or copy expected hashes into a failed report. If the verifier really read different bytes, correct the input and rerun before approval.
- **Lost reply or nonzero Oh exit:** those are not proof the review failed to record. `--write-receipt`, first after the executable, reports on stderr only on failure: `committed_rejected` and `committed_reply_failed` mean do not repeat; `unknown` or no diagnostic means check first; `not_started` means this call did not start a write. In the same volume run `resident handoff --id` with just the task ID flag and inspect `recovery`. Use `replay --submission` with the **original** full ticket to check its verdict and distinguish it from current task status. If no verdict was recorded and that exact filing is still pending, reuse the same report and actual exit if still applicable; don't rerun the validator just to recover the ledger state.

When checking the archived review, compare your stdout file's hash with `externalReceipt.stdoutSha256`, not `ohOutputSha256` (the whole receipt digest). Replay checks the archived filing, report and receipt bindings; it does not execute the program or independently establish its identity, inputs, exit code or conclusions. A later handoff's `inputMatch.status: matches` compares only the four filing declarations. It can appear for a rejected report and does not prove `--check-input` was used when reviewing.

## Use the protocol the question was filed with

This gate applies only to unpinned external review in an explicit standalone ordinary materials volume, not Git, a continuation, or a mounted parent. For a native task follow the packet's native guide: Oh replays the built-in verifier, and the reviewer omits `--exit`, `--stdout`, `--contract` and `--check-input`. For a pinned external task use its existing contract instead: keep the real exit and stdout, but do not pass either `--check-input` or a replacement `--contract`. The supported fixed protocols are `counter.check/v1` and `counter.relay/v1`; both require exit 0 and `accepted: true` for approval, with `halts` or `nonhalts` in `verdict` (also `rule` for `counter.check/v1`).

Implementation: `cmd/oh/resident_review_guide.go`, `cmd/oh/resident_input_match.go`, `cmd/oh/resident.go`, `worldpack/oh/resident/report.go`, and `worldpack/oh/resident/verify.go`.
