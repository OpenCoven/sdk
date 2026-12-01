"""Run native, disposable conformance against pinned producers and the current SDK HEAD."""
import base64
import functools
import hashlib
import http.server
import json
import os
import platform
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[2]
COMPASS = "e86a211e6f41c8275608f7e1a65987cb0a2ef5b1"
PSYCHE = "070f8c74357c1d78bfbcc59745034c1b48b028ec"
BASE = "6e816c59d3a288b04362ae40cac7f98279768f7e"
CAVE = "0648070e505ef3e778efaf751a5c56b715b87202"
HERE = Path(__file__).resolve().parent
PNPM = ["corepack", "pnpm@10.34.0"]


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def output(*args, cwd=None):
    result = subprocess.run(args, cwd=cwd, stdout=subprocess.PIPE, text=True)
    if result.returncode:
        print(result.stdout, file=sys.stderr, flush=True)
        result.check_returncode()
    return result.stdout.strip()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def checkout(repo, revision, dest):
    run("git", "init", "-q", dest)
    run("git", "fetch", "-q", "--depth=1", f"https://github.com/OpenCoven/{repo}.git", revision, cwd=dest)
    run("git", "checkout", "--quiet", "--detach", "FETCH_HEAD", cwd=dest)
    require(output("git", "rev-parse", "HEAD", cwd=dest) == revision, "Unexpected source revision")


def verify_archives(consumer):
    lock = json.loads((consumer / "package-lock.json").read_text())["packages"]
    names = ["@opencoven/sdk-core", "@opencoven/cave-client"]
    local = {"node_modules/" + name for name in names}
    dependencies = {
        key: {field: entry.get(field) for field in ("version", "resolved", "integrity")}
        for key, entry in lock.items() if key and key not in local
    }
    expected = json.loads((HERE / "consumer-dependencies.json").read_text())
    for key in sorted(dependencies.keys() | expected.keys()):
        require(dependencies.get(key) == expected.get(key), f"External consumer dependency drift: {key}")
    packages = {}
    for name in names:
        entry = lock["node_modules/" + name]
        require(entry["resolved"].startswith("file:"), "Expected an installed local tarball")
        archive = consumer / entry["resolved"][5:]
        require(archive.resolve().parent == consumer.resolve() and archive.suffix == ".tgz",
                f"Expected {name} tarball in the disposable consumer")
        data = archive.read_bytes()
        sri = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
        require(sri == entry["integrity"], f"Installed integrity differs for {name}")
        packages[name] = {"archive": archive.name, "sha256": hashlib.sha256(data).hexdigest(), "integrity": sri}
    return {"packages": packages, "dependencies": dependencies,
            "lockSha256": hashlib.sha256((consumer / "package-lock.json").read_bytes()).hexdigest()}


def qualify(compass, cave, sdk, consumer, evidence, tools):
    evidence.mkdir()
    require(output("git", "rev-parse", "HEAD", cwd=cave) == CAVE, "Unexpected Cave revision")
    print("Compass", COMPASS, "Cave", CAVE, "SDK", output("git", "rev-parse", "HEAD", cwd=sdk), flush=True)
    result = verify_archives(consumer)
    shutil.copyfile(compass / "scripts/project-read/check.mjs", consumer / "check.mjs")
    run("node", "check.mjs", compass, cwd=consumer)
    harness = compass / "scripts/project-observation"
    for name, flags in [("single", []), ("pages", ["--pagination-control"])]:
        run("node", harness / "qualify.mjs", cave, sdk, consumer, evidence / name, *flags)
        receipt = json.loads((evidence / name / "receipt.json").read_text())
        result[name] = receipt
        print(json.dumps(receipt), flush=True)
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(compass / "dist"))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        try:
            browser_log = output("node", harness / "browser.mjs", f"http://127.0.0.1:{server.server_port}/", evidence / "single", tools)
            print(browser_log, flush=True)
            result["browserChecks"] = [line for line in browser_log.splitlines() if line.endswith("capture sequence passed")]
            require(len(result["browserChecks"]) == 4, "Expected four Compass browser checks")
        finally:
            server.shutdown()
            thread.join()
    return result


def main(work):
    require(not output("git", "status", "--porcelain", cwd=ROOT), "Use a clean SDK checkout")
    require(platform.system() == "Darwin", "Native macOS is required for this qualification")
    receipt = {"sdk": output("git", "rev-parse", "HEAD", cwd=ROOT), "controlSdk": BASE, "compass": COMPASS,
               "cave": CAVE, "psyche": PSYCHE, "platform": platform.platform(),
               "node": output("node", "--version"), "npm": output("npm", "--version"),
               "pnpm": output(*PNPM, "--version"), "python": platform.python_version()}
    compass, psyche = work / "compass", work / "psyche"
    checkout("coven-compass", COMPASS, compass)
    checkout("psyche", PSYCHE, psyche)
    tools = work / "browser-tools"
    shutil.copytree(HERE / "browser-tools", tools)
    run("npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund", cwd=tools)
    receipt["browserLockSha256"] = hashlib.sha256((tools / "package-lock.json").read_bytes()).hexdigest()
    run(tools / "node_modules/.bin/playwright", "install", "chromium", "webkit")
    baseline = work / "baseline"
    run("bash", compass / "scripts/qualify-project-read.sh", "--prepare-live", baseline)
    require(output("git", "rev-parse", "HEAD", cwd=baseline / "sdk") == BASE, "Unexpected SDK control")
    receipt["control"] = qualify(compass, baseline / "cave", baseline / "sdk", baseline / "consumer", work / "control", tools)

    consumer = work / "candidate"
    consumer.mkdir()
    run(*PNPM, "install", "--frozen-lockfile", cwd=ROOT)
    run(*PNPM, "--filter", "@opencoven/cave-client...", "run", "build", cwd=ROOT)
    for package in ["core", "cave"]:
        run(*PNPM, "--dir", ROOT / "packages" / package, "pack", "--pack-destination", consumer)
    manifest = json.loads((baseline / "consumer/package.json").read_text())
    for package in ["@opencoven/sdk-core", "@opencoven/cave-client"]:
        prefix = package.removeprefix("@").replace("/", "-")
        archive, = consumer.glob(prefix + "-*.tgz")
        manifest["dependencies"][package] = "file:" + archive.name
    (consumer / "package.json").write_text(json.dumps(manifest))
    run("npm", "install", "--ignore-scripts", "--no-audit", "--no-fund", cwd=consumer)
    receipt["candidate"] = qualify(compass, baseline / "cave", ROOT, consumer, work / "candidate-results", tools)

    receipt["rustc"] = output("rustc", "-vV", cwd=psyche)
    target = next(line.split()[1] for line in receipt["rustc"].splitlines() if line.startswith("host:"))
    archive = work / "profile.tar.gz"
    run("python3", psyche / "profiles/first-build-profile/kit.py", "build", "--target", target,
        "--source", PSYCHE, "--archive", archive, cwd=psyche)
    kit = work / "profile"
    kit.mkdir()
    receipt["kit"] = {"origin": "source-built", "target": target, "sha256": hashlib.sha256(archive.read_bytes()).hexdigest()}
    run("tar", "-xzf", archive, "-C", kit)
    shutil.copyfile(ROOT / "conformance/psyche-compass/intent.mjs", consumer / "intent.mjs")
    lines = output("node", "intent.mjs", kit, PSYCHE, target, cwd=consumer)
    receipt["intentChecks"] = [json.loads(line) for line in lines.splitlines()]
    wrapper_log = output("python3", HERE / "wrapper-controls.py", consumer, kit, PSYCHE, target, work)
    print(wrapper_log, flush=True)
    receipt["wrapperChecks"] = wrapper_log.splitlines()
    return receipt


if __name__ == "__main__":
    os.umask(0o077)
    destination = Path(os.environ["CONFORMANCE_RECEIPT"]) if "CONFORMANCE_RECEIPT" in os.environ else (
        Path(tempfile.mkdtemp(prefix="sdk-conformance-receipt-")) / "receipt.json")
    require(not destination.exists(), "Use a new receipt path for each qualification")
    with tempfile.TemporaryDirectory(prefix="sdk-psyche-compass-") as directory:
        receipt = main(Path(directory).resolve())
    with destination.open("x") as stream:
        json.dump(receipt, stream, indent=2)
        stream.write("\n")
    print("PASS Psyche experimental intent and Compass Project read", destination, flush=True)
