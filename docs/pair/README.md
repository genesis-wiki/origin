# Compare paired temperature snapshots

> Copyright (c) 2026 dwgx. All rights reserved. Public reading only. Other uses require prior written permission from dwgx. The following commands are for authorized users.

Compare two temperature grids against a common reference and find when
changing regional weights would reverse their ranking. Put `pair_series.py`
and the bundled `weight_sensitivity.py` in the same directory. The analyzer is
loaded only from that directory, not from the Python search path. All you
need is Python 3.8 or later and its standard library; no installation or
network step is required.

## Run with your own data

```sh
python -I -B pair_series.py ref.csv a.csv b.csv --ratio 2
```

Each UTF-8 CSV must start with `time,cell,region,area_m2,value_mk` in that
order. Use UTC timestamps in `YYYY-MM-DDTHH:MM:SSZ`, including `:00:00`
at whole hours; decimal integer square metres greater than zero; and
decimal integer millikelvin (an optional minus sign is allowed). Use
nonblank, case-sensitive cell and
region IDs. Rows may be in any order; keys `(time,cell)` must be unique.
The reference must have the same cells, regions, and areas at every time.
A and B must each match every reference key, region, and area. The
reference defines the intended times and grid; the tool does not infer a
cadence or detect samples missing from all three inputs.

Each cell contributes `area_m2 * abs(candidate_value_mk - reference_value_mk)`
before any aggregation. Within each weighting group, the same coefficient
from 1 to `--ratio` applies to both candidates. The bound must be at least
1 and can be an integer, finite decimal, or fraction such as `3/2`.

- `by_time`: a separate regional sensitivity analysis at each time.
- `fixed_region`: one coefficient per region, held fixed across all times.
- `variable_time_region`: each time and region pair may have its own coefficient.
- `equal_time_variable_region`: reweight regions within each time, divide
  by that time's weighted area, then average the times equally.

The pooled analyses use the same samples, treating times equally before
reweighting. Both divide the sum of weighted error differences by the sum
of weighted area across the full panel. With variable coefficients, a time
can contribute more weighted area than another; this is not an average of
separately normalized results. The equal-time control instead keeps each
time's influence fixed. None is a time integral: snapshot spacing does
not enter the calculation.

## Read the JSON

One object is printed on success. Bad input exits with status 2 and a
diagnostic on stderr, without a partial JSON result or any changes to the
inputs. A missing or unloadable bundled analyzer is an error. For missing
rows the diagnostic identifies the expected key and
its reference row; for bad or extra rows it identifies the offending row.

Each item in `by_time` and each pooled result has `groups` and `analysis`.
`groups` identifies each region (and `time` for pooled variable weighting),
giving its `area_m2`, A and B
`*_absolute_error_mk_m2` sums, and local `b_minus_a_mk_exact`. For fixed
regions, area is summed over the time samples (square metre-samples), not
unique physical area. Area and error sums are decimal integer strings;
keys such as `band_count` and witness indices are JSON integers.

`analysis.baseline` uses all weights 1. `minimum` and `maximum` bound
B's weighted mean absolute error minus A's, in mK. A positive difference
favors A, a negative difference favors B. Exact mK values and `ratio_exact`
are strings containing an integer or a reduced fraction; `_approx` strings
are for display only. In either endpoint, give the bound to the one-based
`high_weight_band_indices` in the matching `groups` array and give 1 to
the rest. For a `by_time` result, its outer `time` identifies the snapshot.
`leave_one_out` is an additional diagnostic using the same group indices.

`possible_winners` lists `a`, `tie`, or `b` as reachable. `critical` gives
the positive and negative difference totals (`positive_mk_m2` and
`negative_mk_m2`, both nonnegative integer strings). `critical.ratio_exact`
is the first bound where an opposing weighting can tie. A tie is not a
reversal: a strict opposite winner is possible only above the threshold.
A baseline tie with opposing differences has threshold 1. With no opposing
differences the threshold is `null`; if all differences vanish, every
weighting ties.

The equal-time control reports `minimum_b_minus_a_mk_exact`,
`maximum_b_minus_a_mk_exact`, and `possible_winners`, not a critical ratio.
Use every snapshot's minimum witness together to attain the lower bound,
or every maximum witness to attain the upper bound.

## Hand-check with an invented example

Save these three small files and run the command above:

`ref.csv`

```csv
time,cell,region,area_m2,value_mk
2026-01-01T00:00:00Z,x,north,1,0
2026-01-01T01:00:00Z,x,north,1,0
```

`a.csv`

```csv
time,cell,region,area_m2,value_mk
2026-01-01T00:00:00Z,x,north,1,0
2026-01-01T01:00:00Z,x,north,1,2
```

`b.csv`

```csv
time,cell,region,area_m2,value_mk
2026-01-01T00:00:00Z,x,north,1,3
2026-01-01T01:00:00Z,x,north,1,0
```

The two snapshots give differences of +3 and -2 mK. A fixed regional
weight cancels, leaving `(3 - 2) / 2 = 1/2` mK, so only A can win.
With variable weights and ratio 2, the minimum is `(3 - 2*2) / 3 = -1/3`
mK (B wins, weighting the second time twice), and the maximum is
`(2*3 - 2) / 3 = 4/3` mK (A wins, weighting the first time twice). The first
tie is at ratio `3/2`. The equal-time control stays at `1/2`: the pooled
reversal comes from changing the times' total weights, not from a
within-time regional tradeoff.

For a within-time reversal, take two equal-area regions and snapshot
differences `[[+4, -3], [-3, +4]]` in mK (rows are times, columns are regions).
At ratio 2 the fixed result is `1/2`, but the equal-time variable bounds are
`[-2/3, 5/3]`. Both examples are invented, not measured temperatures.

`weight_sensitivity.py` is copied unchanged from ORIGIN's
`cmd/temperature-history`. The release rights notice applies to the
original software and documentation. Public access does not authorize
running, research, copying, modification, redistribution, or organizational
or commercial use. Applicable law, platform rights, third-party terms and
prior valid grants are unaffected. See the site's Terms page for the full
notice and permission requests.
