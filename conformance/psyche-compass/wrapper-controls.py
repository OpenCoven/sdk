"""Check the installed wrapper's failure paths using an isolated, deliberately invalid kit."""
from pathlib import Path
import shutil
import subprocess
import sys

consumer, kit, source, target, work = sys.argv[1:]
consumer, kit = Path(consumer), Path(kit)
control = Path(work) / "invalid-kit"
(control / "bin").mkdir(parents=True)
(control / "vectors").mkdir()
vector = "psyche.intent.v1.json"
shutil.copyfile(kit / "vectors" / vector, control / "vectors" / vector)
verifier = control / "bin/verify-profile"


def expect_failure(label, diagnostic):
    result = subprocess.run(["node", "intent.mjs", control, source, target], cwd=consumer,
                            capture_output=True, text=True, timeout=75)
    if result.returncode == 0 or diagnostic not in result.stderr or result.stdout.strip():
        raise RuntimeError(f"{label}: unexpected outcome (exit {result.returncode}): {result.stderr}")
    print(f"PASS wrapper refusal: {label}", flush=True)


expect_failure("missing verifier", "ENOENT")
verifier.write_text("""#!/bin/sh
echo '{"result":"denied","code":"intent_verified","redispatch":false}'
""")
verifier.chmod(0o700)
expect_failure("contradictory result", "AssertionError")
verifier.write_text("#!/bin/sh\nexec sleep 70\n")
expect_failure("verifier timeout", "ETIMEDOUT")

nested = consumer / "node_modules/@opencoven/cave-client/node_modules/@opencoven/sdk-core"
nested.parent.mkdir(parents=True, exist_ok=True)
shutil.copytree(consumer / "node_modules/@opencoven/sdk-core", nested)
try:
    expect_failure("different SDK core", "Cave client uses a different SDK core")
finally:
    shutil.rmtree(nested)
