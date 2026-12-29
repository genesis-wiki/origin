"""Verify the downloaded ORIGIN evidence excerpt without an engine or network."""

import hashlib
import json
from pathlib import Path
import re
import sys


EXCERPT_BYTES = 5171
EXCERPT_SHA256 = "08a9632cb21d6945e1f7306faa63cd8c4aa30e4a7ca6dcb6e70a4f321d8c2e88"
EXPECTED_OBSERVATION = {"effort": 2, "reading": -1, "reserve": 1}
EXPECTED_RAIN_STEPS = 16
CHECKPOINTS = (
    ("original_end", 16, 65),
    ("source_branch", 7, 33),
    ("exported_parent", 0, 1),
    ("exported_branch", 7, 33),
    ("recipient_prefix", 7, 33),
    ("recipient_end", 16, 69),
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify_excerpt(raw):
    require(len(raw) == EXCERPT_BYTES,
            "File size differs from the excerpt. Use the original JSON download.")
    require(hashlib.sha256(raw).hexdigest() == EXCERPT_SHA256,
            "SHA-256 does not match the exact excerpt.")
    record = json.loads(raw)
    require(record["format"] == "origin.catchment.comparison.v1", "Unrecognized excerpt format.")

    original, branch = (record["comparison"][name] for name in ("original", "branch"))
    require(len(original) == len(branch) == 7 and original[:6] == branch[:6],
            "The histories do not match through step 6.")
    expected_actions = ["inspect", "rest", "rest", "clear", "collect", "rest"]
    require([(row["step"], row["action"], row["outcome"]) for row in original[:6]] ==
            [(step, action, "granted") for step, action in enumerate(expected_actions, 1)],
            "The first six actions or verdicts do not match the record.")

    canonical = json.dumps(EXPECTED_OBSERVATION, sort_keys=True, separators=(",", ":")).encode("utf-8")
    observation_hash = "sha256:" + hashlib.sha256(canonical).hexdigest()
    for side in ("original", "branch"):
        entry = record["step_7_inputs"][side]
        require(entry["observation"] == EXPECTED_OBSERVATION and entry["observation_sha256"] == observation_hash,
                "The step 7 observations or their hashes do not match.")

    require(original[6] == {
        "step": 7,
        "rain_input": 0,
        "action": "collect",
        "outcome": "denied",
        "public_after": {"reserve": 0, "effort": 2, "reading": -1},
        "reason": "precondition-unsatisfied",
    } and branch[6] == {
        "step": 7,
        "rain_input": 0,
        "action": "rest",
        "outcome": "granted",
        "public_after": {"reserve": 0, "effort": 4, "reading": -1},
    }, "The step 7 actions, verdicts or resulting public states do not match.")

    original_rain, received_rain = (record["rain_input_by_step"][side] for side in ("original", "recipient"))
    require(len(original_rain) == EXPECTED_RAIN_STEPS and original_rain == received_rain and
            [row["rain_input"] for row in original] == original_rain[:7] and
            [row["rain_input"] for row in branch] == received_rain[:7],
            "The two rain sequences do not agree.")

    cuts = record["checkpoints"]
    for name, step, records in CHECKPOINTS:
        cut = cuts[name]
        require((cut["step"], cut["records"]) == (step, records) and
                re.fullmatch(r"sha256:[a-f0-9]{64}", cut["prefix_sha256"]),
                "A recorded checkpoint is missing or does not match.")
    require(cuts["source_branch"] == cuts["exported_branch"] == cuts["recipient_prefix"],
            "The export and recipient prefix digests do not agree.")


def main(arguments):
    if len(arguments) != 1:
        print("Usage: python verify.py step-comparison.json", file=sys.stderr)
        return 2
    try:
        with Path(arguments[0]).open("rb") as selected:
            verify_excerpt(selected.read(EXCERPT_BYTES + 1))
    except OSError:
        print("Check failed: could not read the specified file.", file=sys.stderr)
        return 1
    except (ValueError, KeyError, TypeError) as error:
        print(f"Check failed: {error}", file=sys.stderr)
        return 1
    print("PASS: exact file. Steps 1-6 match. At step 7 both saw reserve 1, effort 2, reading -1; "
          "the original records collect / denied and the branch rest / granted. "
          "All 16 rain inputs and the three handoff prefix digests match.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
