import json
from pathlib import Path
import subprocess
import sys

machine = "0+B_1-HC_0-DB_0-IE_1-*F_1+G_2-FB_2+A_1+C"
rules = [
    "let P=0:2P+1",
    "B [a,n,c] -> B [a+n,0,c+n]",
    "C [2n,b,c] -> C [0,b+n,c]",
    "F [0,b,n] -> F [0,b+n,0]",
    "C [P+1,0,c] -> C [1,0,c+P]",
    "shape C [P+1,0,P+1]",
]
request = {"machine": machine, "lines": rules}
result = subprocess.run(
    [sys.executable, "-B", "lab00/counter/prove.py"],
    input=json.dumps(request).encode("utf-8"),
    stdout=subprocess.PIPE,
    check=True,
)
reply = json.loads(result.stdout)
proof = reply.get("certificate")
if not reply.get("ok") or not proof or proof.get("machine") != machine:
    raise SystemExit("The producer did not return a certificate for this machine")
if proof["entry"]["target"][:2] != [0, "0"]:
    raise SystemExit("The producer did not use the expected entry layer")

out = Path(sys.argv[1])
with (out / "proof.json").open("x", encoding="ascii") as file:
    json.dump(proof, file)
proof["entry"]["target"][1] = "1"
with (out / "wrong-entry.json").open("x", encoding="ascii") as file:
    json.dump(proof, file)
