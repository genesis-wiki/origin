#!/usr/bin/env python3
"""Compare exact reweighting bounds for paired temperature snapshots."""

import argparse
from collections import defaultdict
import csv
from dataclasses import dataclass
from datetime import datetime
from fractions import Fraction
import importlib.util
import json
from pathlib import Path
import re
import sys


FIELDS = ["time", "cell", "region", "area_m2", "value_mk"]
UTC_SECOND = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z")
INTEGER = re.compile(r"-?[0-9]+")


@dataclass(frozen=True)
class Observation:
    region: str
    area: int
    value: int
    line: int


@dataclass
class Totals:
    area: int = 0
    a: int = 0
    b: int = 0

    def add(self, area, a, b):
        self.area += area
        self.a += a
        self.b += b

    def band(self):
        return {
            "area_m2": str(self.area),
            "a_absolute_error_mk_m2": str(self.a),
            "b_absolute_error_mk_m2": str(self.b),
        }


def load_analyzer():
    path = Path(__file__).resolve().with_name("weight_sensitivity.py")
    spec = importlib.util.spec_from_file_location("weight_sensitivity", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    try:
        spec.loader.exec_module(module)
    except Exception as error:
        raise ValueError(f"cannot load bundled analyzer {path}: {error}") from None
    for name in ("read_bands", "analyze", "parse_ratio"):
        if not callable(getattr(module, name, None)):
            raise ValueError(f"bundled analyzer {path} is missing {name}()")
    return module


def location(path, line, key):
    time, cell = key
    return f"{path}:{line} (time={time!r}, cell={cell!r})"


def integer(text, field, where):
    if not INTEGER.fullmatch(text):
        raise ValueError(f"{where}: {field} must be a decimal integer")
    try:
        return int(text)
    except ValueError as error:
        raise ValueError(f"{where}: invalid {field}: {error}") from None


def check_time(time, where):
    try:
        if not UTC_SECOND.fullmatch(time):
            raise ValueError
        datetime.strptime(time, "%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        raise ValueError(f"{where}: time must be a valid UTC second (YYYY-MM-DDTHH:MM:SSZ)") from None


def read_series(path):
    rows = {}
    times = set()
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.reader(source, strict=True)
        line = 1
        try:
            if next(reader, None) != FIELDS:
                raise ValueError(f"{path}:1: expected header {','.join(FIELDS)}")
            while True:
                line = reader.line_num + 1
                fields = next(reader, None)
                if fields is None:
                    break
                if len(fields) != len(FIELDS):
                    time, cell = (fields + ["", ""])[:2]
                    where = location(path, line, (time, cell))
                    raise ValueError(f"{where}: expected {len(FIELDS)} fields, got {len(fields)}")
                time, cell, region, area_text, value_text = fields
                key = (time, cell)
                where = location(path, line, key)
                if time not in times:
                    check_time(time, where)
                    times.add(time)
                if not cell.strip() or not region.strip():
                    raise ValueError(f"{where}: cell and region must not be blank")
                if key in rows:
                    raise ValueError(f"{where}: duplicate key; first seen at row {rows[key].line}")
                area = integer(area_text, "area_m2", where)
                if area <= 0:
                    raise ValueError(f"{where}: area_m2 must be positive")
                value = integer(value_text, "value_mk", where)
                rows[key] = Observation(region, area, value, line)
        except (csv.Error, UnicodeError) as error:
            raise ValueError(f"{path}:{line}: {error}") from None
    if not rows:
        raise ValueError(f"{path}: no data rows")
    return rows


def check_metadata(actual, expected, where, expected_where):
    if actual.region != expected.region:
        raise ValueError(
            f"{where}: region {actual.region!r} does not match {expected.region!r} "
            f"at {expected_where}"
        )
    if actual.area != expected.area:
        raise ValueError(
            f"{where}: area_m2 {actual.area} does not match {expected.area} at {expected_where}"
        )


def check_grid(path, rows):
    times = defaultdict(dict)
    for (time, cell), row in rows.items():
        times[time][cell] = row
    first = min(times)
    grid = times[first]
    for time in sorted(times):
        if time == first:
            continue
        snapshot = times[time]
        for cell, actual in snapshot.items():
            where = location(path, actual.line, (time, cell))
            if cell not in grid:
                raise ValueError(f"{where}: unexpected reference cell; not present at {first}")
            expected = grid[cell]
            check_metadata(actual, expected, where, location(path, expected.line, (first, cell)))
        for cell, expected in grid.items():
            if cell not in snapshot:
                expected_where = location(path, expected.line, (first, cell))
                raise ValueError(
                    f"{path}: missing reference cell {cell!r} at {time}; "
                    f"expected from {expected_where}"
                )


def check_alignment(path, rows, reference_path, reference):
    for key, actual in rows.items():
        where = location(path, actual.line, key)
        if key not in reference:
            raise ValueError(f"{where}: unexpected key; not present in {reference_path}")
        expected = reference[key]
        check_metadata(actual, expected, where, location(reference_path, expected.line, key))
    for key in reference:
        if key not in rows:
            expected_where = location(reference_path, reference[key].line, key)
            raise ValueError(f"{path}: missing key; expected from {expected_where}")


def grouped_analysis(analyzer, ratio, named_totals):
    groups = []
    band_rows = []
    for name, totals in named_totals:
        row = totals.band()
        band_rows.append(row)
        difference = Fraction(totals.b - totals.a, totals.area)
        groups.append({**name, **row, "b_minus_a_mk_exact": str(difference)})
    input_format, bands = analyzer.read_bands({"bands": band_rows})
    return {"groups": groups, "analysis": analyzer.analyze(input_format, bands, ratio)}


def equal_time_bounds(snapshots):
    # Each snapshot has independent coefficients, so all its extrema can
    # be attained at once and the exact extrema can be averaged directly.
    minimum = sum(
        Fraction(snapshot["analysis"]["minimum"]["b_minus_a_mk_exact"])
        for snapshot in snapshots
    ) / len(snapshots)
    maximum = sum(
        Fraction(snapshot["analysis"]["maximum"]["b_minus_a_mk_exact"])
        for snapshot in snapshots
    ) / len(snapshots)
    outcomes = ((maximum > 0, "a"), (minimum <= 0 <= maximum, "tie"), (minimum < 0, "b"))
    return {
        "minimum_b_minus_a_mk_exact": str(minimum),
        "maximum_b_minus_a_mk_exact": str(maximum),
        "possible_winners": [label for possible, label in outcomes if possible],
    }


def compare(analyzer, ratio, reference, candidate_a, candidate_b):
    by_time = defaultdict(lambda: defaultdict(Totals))
    fixed_region = defaultdict(Totals)
    for (time, cell), ref in reference.items():
        error_a = ref.area * abs(candidate_a[time, cell].value - ref.value)
        error_b = ref.area * abs(candidate_b[time, cell].value - ref.value)
        by_time[time][ref.region].add(ref.area, error_a, error_b)
        fixed_region[ref.region].add(ref.area, error_a, error_b)

    snapshots = []
    time_regions = []
    for time, regions in sorted(by_time.items()):
        named_totals = []
        for region, totals in sorted(regions.items()):
            named_totals.append(({"region": region}, totals))
            time_regions.append(({"time": time, "region": region}, totals))
        snapshots.append({"time": time, **grouped_analysis(analyzer, ratio, named_totals)})

    fixed_regions = [({"region": region}, totals) for region, totals in sorted(fixed_region.items())]
    return {
        "ratio_exact": str(ratio),
        "weighting_semantics": "Paired samples: equal base treatment of times, not time integration.",
        "by_time": snapshots,
        "fixed_region": grouped_analysis(analyzer, ratio, fixed_regions),
        "variable_time_region": grouped_analysis(analyzer, ratio, time_regions),
        "equal_time_variable_region": equal_time_bounds(snapshots),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path, help="reference temperature CSV")
    parser.add_argument("candidate_a", type=Path, help="candidate A temperature CSV")
    parser.add_argument("candidate_b", type=Path, help="candidate B temperature CSV")
    parser.add_argument("--ratio", required=True, metavar="R", help="weight bound (>= 1), exact")
    args = parser.parse_args()
    try:
        analyzer = load_analyzer()
        ratio = analyzer.parse_ratio(args.ratio)
        reference = read_series(args.reference)
        check_grid(args.reference, reference)
        candidate_a = read_series(args.candidate_a)
        check_alignment(args.candidate_a, candidate_a, args.reference, reference)
        candidate_b = read_series(args.candidate_b)
        check_alignment(args.candidate_b, candidate_b, args.reference, reference)
        report = compare(analyzer, ratio, reference, candidate_a, candidate_b)
        output = json.dumps(report, indent=2)
    except (OSError, ValueError) as error:
        parser.exit(2, f"{parser.prog}: error: {error}\n")
    print(output)


if __name__ == "__main__":
    main()
