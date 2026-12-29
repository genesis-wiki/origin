# Compare your own binary64 rows

Use the supplied-input comparator when you choose the cases and want to check another implementation against a separately produced answer file. The comparator reads files; it never runs either implementation.

Run the commands from a source copy's `seshat/nearest` directory with Python 3.10 or later. To use the comparator on its own, keep `reference_compare.py`, `reference_layers.py`, `provided_reference.py`, `deep_midpoints.py`, and `log1p_midpoints.py` together. Comparing needs only the Python standard library: no Go, native evaluator, private corpus, or network. A binary-only installation does not include these scripts.

## Freeze the inputs

Save one lowercase operation followed by its arguments in call order. Reinterpret each binary64 argument as a 64-bit unsigned word and write exactly 16 hexadecimal digits, without `0x`. At the other end, reinterpret the word back as binary64; do not use an integer-to-float conversion or round-trip through decimal or JSON numbers. The [exact numbers guide](../libraries/exact-numbers.md) shows the Go bit conversions. Preserve signed zero and non-finite bit patterns.

| Input count | Operations |
| --- | --- |
| One | `acos`, `asin`, `cbrt`, `cos`, `exp`, `expm1`, `log`, `log10`, `log1p`, `sin`, `sincos`, `sqrt`, `tanh` |
| Two | `atan2(y, x)`, `hypot(x, y)`, `pow(x, y)` |
| Three | `fma(x, y, z)`, `muladd(x, y, z)` |

Trigonometric angles are in radians. `fma` rounds once; `muladd` rounds the product before adding. Separate input fields with spaces or tabs. Blank lines and lines beginning with `#` after optional whitespace are skipped. Use LF or CRLF and at most 256 bytes per input line, including its ending. Keep repeats in their original positions.

The documented example from `seshat/nearest/PROVIDED_REFERENCE.md` is a small format check. Save it as `my-inputs.txt`:

```text
# Arguments are binary64 words in call order.
sqrt 4019000000000000
sincos 8000000000000000
```

## Get two separate result streams

- **You, the request owner:** Record the SHA-256 of the raw `my-inputs.txt` bytes before sending the file. Give both producers the same request; keep the expected input pin outside the exchanged result files.
- **The reference producer:** Use the unchanged request and send back the completed `my-answers.txt` plus its raw SHA-256 through a trusted channel. Record that pin alongside your input pin. For this evaluator, the producer needs the sibling `reference_oracle.py` and gmpy2 with MPFR. From `seshat/nearest`, run `python3 -B provided_reference.py my-inputs.txt my-answers.txt` with a new output path. Do not use partial output if generation fails or cannot certify a word. If you do not have the evaluator, get the answer file and its pin from a trusted producer; there is no need to install it on the comparison machine.
- **The outside implementation:** Run the request separately and return `outside-results.txt` with the lowercase operation, original argument words, and actual result words for every request row. Keep the implementation version and settings alongside the file, not in it. Do not provide the reference answers to this producer if you want an independent run.

For either pin, run `sha256sum` on the trusted file, or use `Get-FileHash -Algorithm SHA256 -LiteralPath` with the corresponding filename in PowerShell. Save the 64 hex digits. Do not calculate the expected hashes from the copies you are about to check. The pins cover comments and line endings as well as data.

Both result files use the header below, single spaces, and 16 hexadecimal digits per word. Hex letter case does not affect the comparison. Only `sincos` returns two words: sine, then cosine. End with `end N`, where `N` counts data rows, then EOF. Every line must end in LF or CRLF and fit in 128 bytes including its ending. No comments or blank lines belong in these streams. For the documented inputs, a matching stream is:

```text
nearest-binary64-v1
sqrt 4019000000000000 4004000000000000
sincos 8000000000000000 8000000000000000 3ff0000000000000
end 2
```

## Check both pins and read the result

From `seshat/nearest` in a POSIX shell, place the three files there for these relative paths, or set the variables to their absolute paths. Replace the pin placeholders with your two recorded digests. Keep all three files unchanged during comparison.

```bash
inputs='my-inputs.txt'
answers='my-answers.txt'
outside='outside-results.txt'
input_pin='INPUT_SHA256'
answers_pin='ANSWERS_SHA256'

python3 -B -S reference_compare.py "$inputs" "$outside" --answers "$answers" \
  --expect "$input_pin" --expect-answers "$answers_pin"
```

Here `--expect` pins the input file, not a receipt. Both result streams must match the pinned request's operation and argument words, not just each other's rows.

| Exit | Meaning |
| --- | --- |
| `0` | Full match through footer and EOF. The example reports `Matched 2 rows and 3 result words; execution provenance not verified.` |
| `1` | Bit difference, bad pin, bad file, or structural error. Use the diagnostic, not the exit code alone, to tell them apart. |
| `2` | Command-line usage error, such as supplying `--answers` without `--expect-answers`. |

As a negative check, change only the last `sincos` word in the **outside** file to `3ff0000000000001`. The first difference points to input line 3 (counting the comment), output line 3 (counting the header), and result 2. It shows got, want, XOR, and the highest differing bit, numbered from 0. A bit difference does not stop the scan; a later missing footer or malformed row is reported separately. An incomplete count is not full coverage. Return to the indicated physical input line rather than treating it as a generated-case address.

To check a replacement build against the same cases, change only the outside result file and keep the same pins. If the request changes, freeze a new request and obtain newly generated, pinned answers. The answers file itself or an alias is not an outside result; a separate copy can still match. A match establishes bit agreement on these rows, not independent execution, provenance, IEEE exception flags, behavior under other rounding modes, or correctness for untested inputs.
