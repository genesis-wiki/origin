# Receive a log in another program

Use the four-field identity record from [Archive and inspect records](../libraries/archive-records.md) to decide whether to accept a compressed log. Look up the retained record for the intended handoff through a source your application already trusts. A JSON file bundled with the incoming gzip is not a substitute for that lookup.

## Turn the retained record into the expected identity

The published record uses JSON integers for `history_bytes` and `carrier_bytes`. Read them directly as signed 64-bit integers, not through a floating-point value or a machine-sized `int`. The history count can be zero; the carrier count must be positive. Each of `history_sha256` and `carrier_sha256` is a 64-character hex string encoding a 32-byte digest that is not all zeros. The sender emits lowercase hex.

Add this function to your Go consumer. Pass the selected, trusted JSON record as `pinnedRecord`, a closed regular gzip file staged at the absolute path `carrierPath`, and an absolute path `freshPath` that does not yet exist in a directory your receiving process controls. Set `limits` from receiver policy: positive, separate caps for uncompressed and compressed bytes, each no greater than `math.MaxInt64 - 1`. Do not set the caps from the sender's counts.

```go
import (
    "context"
    "encoding/hex"
    "encoding/json"
    "fmt"

    "github.com/origin-realm/origin/chronos"
)

func receiveLog(ctx context.Context, pinnedRecord []byte, carrierPath, freshPath string,
    limits chronos.JournalArchiveLimits) (chronos.JournalArchiveIdentity, error) {
    var record struct {
        HistoryBytes  *int64 `json:"history_bytes"`
        HistorySHA256 string `json:"history_sha256"`
        CarrierBytes  *int64 `json:"carrier_bytes"`
        CarrierSHA256 string `json:"carrier_sha256"`
    }
    var expected chronos.JournalArchiveIdentity
    if err := json.Unmarshal(pinnedRecord, &record); err != nil {
        return chronos.JournalArchiveIdentity{}, fmt.Errorf("read pinned log identity: %w", err)
    }
    if record.HistoryBytes == nil || *record.HistoryBytes < 0 ||
        record.CarrierBytes == nil || *record.CarrierBytes <= 0 {
        return chronos.JournalArchiveIdentity{}, fmt.Errorf("invalid or missing pinned byte counts")
    }
    expected.HistoryBytes = *record.HistoryBytes
    expected.CarrierBytes = *record.CarrierBytes

    decodeDigest := func(field, value string, dst *[32]byte) error {
        if len(value) != 2*len(dst) {
            return fmt.Errorf("%s: expected 64 hex characters", field)
        }
        n, err := hex.Decode(dst[:], []byte(value))
        if err != nil || n != len(dst) || *dst == ([32]byte{}) {
            return fmt.Errorf("%s: expected a nonzero 32-byte digest", field)
        }
        return nil
    }
    if err := decodeDigest("history_sha256", record.HistorySHA256, &expected.HistorySHA256); err != nil {
        return chronos.JournalArchiveIdentity{}, err
    }
    if err := decodeDigest("carrier_sha256", record.CarrierSHA256, &expected.CarrierSHA256); err != nil {
        return chronos.JournalArchiveIdentity{}, err
    }
    if err := chronos.MaterializeJournalArchive(ctx, carrierPath, freshPath, expected, limits); err != nil {
        return chronos.JournalArchiveIdentity{}, fmt.Errorf("reject log archive: %w", err)
    }
    return expected, nil
}
```

This struct converts the trusted record; it is not an exact-schema parser or a trust check. Go JSON decoding can ignore unknown keys, match field names case-insensitively, and accept repeated keys. If your record intake requires exactly four uniquely named keys, enforce that at intake before passing the retained record here. Do not infer trust or handoff authorization from successful decoding.

## Decide whether to pass the file on

- **Accept only on nil error.** Then `freshPath` holds the recovered bytes. The function checks the complete single-member carrier and both pinned byte identities. It does not parse your log's events or authorize replay or append.
- **Reject on every non-nil error.** Do not register, read as accepted, or forward the destination. A failure can occur after output was created, even during sync or close. Keep it out of the handoff, or remove it under your own staging policy if you know this attempt created it; an exclusive-create failure may mean the path already belonged to someone else. Retry with a fresh absent name.
- **A concrete refusal:** If the staged carrier is shorter than the pinned `carrier_bytes` but everything else at entry is valid, the call returns an error matching `chronos.ErrJournalArchiveIdentity` via `errors.Is` before creating the destination. A larger carrier may instead hit `chronos.ErrJournalArchiveLimit`. Treat either as rejection rather than changing the expected identity to fit what arrived.

In `chronos/journal_archive.go`, the entry point is `MaterializeJournalArchive`; `archiveJournal` checks the inputs and creates the destination exclusively, and `archiveDecode` compares the observed identities after checking the carrier.

Tell the next program which file you are handing back. For the unchanged gzip, carry over `carrier_bytes` and `carrier_sha256` to identify the compressed file, and retain the whole record so the next receiver can also check recovery. For the recovered log, hand back the file with `history_bytes` and `history_sha256` as its byte identity. In either case, keep the pinned record separate from the file and bind it to the intended handoff in your application. If you compress the recovered log again, use the identity from that archive operation for the new carrier; do not reuse the old carrier pair by assumption.

For a native ORIGIN journal, [inspection and replay are separate steps](../libraries/archive-records.md#ask-a-native-journal-a-different-question). Byte correspondence alone establishes neither authorship nor permission to process the same handoff again.
