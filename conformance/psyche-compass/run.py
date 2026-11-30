"""Run native, disposable conformance against pinned producers and the current SDK HEAD."""
import base64
import functools
import hashlib
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[2]
COMPASS = "e86a211e6f41c8275608f7e1a65987cb0a2ef5b1"
PSYCHE = "070f8c74357c1d78bfbcc59745034c1b48b028ec"
BASE = "6e816c59d3a288b04362ae40cac7f98279768f7e"
CAVE = "0648070e505ef3e778efaf751a5c56b715b87202"
PNPM = ["corepack", "pnpm@10.34.0"]


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def output(*args, cwd=None):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()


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
    for name in ["@opencoven/sdk-core", "@opencoven/cave-client"]:
        entry = lock["node_modules/" + name]
        require(entry["resolved"].startswith("file:"), "Expected an installed local tarball")
        archive = consumer / entry["resolved"][5:]
        data = archive.read_bytes()
        sri = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
        require(sri == entry["integrity"], f"Installed integrity differs for {name}")
        print(name, archive.name, hashlib.sha256(data).hexdigest(), flush=True)


def qualify(compass, cave, sdk, consumer, evidence, tools):
    evidence.mkdir()
    require(output("git", "rev-parse", "HEAD", cwd=cave) == CAVE, "Unexpected Cave revision")
    print("Compass", COMPASS, "Cave", CAVE, "SDK", output("git", "rev-parse", "HEAD", cwd=sdk), flush=True)
    verify_archives(consumer)
    shutil.copyfile(compass / "scripts/project-read/check.mjs", consumer / "check.mjs")
    run("node", "check.mjs", compass, cwd=consumer)
    harness = compass / "scripts/project-observation"
    for name, flags in [("single", []), ("pages", ["--pagination-control"])]:
        run("node", harness / "qualify.mjs", cave, sdk, consumer, evidence / name, *flags)
        receipt = json.loads((evidence / name / "receipt.json").read_text())
        print(json.dumps(receipt), flush=True)
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(compass / "dist"))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        try:
            run("node", harness / "browser.mjs", f"http://127.0.0.1:{server.server_port}/", evidence / "single", tools)
        finally:
            server.shutdown()
            thread.join()


def main(work):
    require(not output("git", "status", "--porcelain", cwd=ROOT), "Use a clean SDK checkout")
    compass, psyche = work / "compass", work / "psyche"
    checkout("coven-compass", COMPASS, compass)
    checkout("psyche", PSYCHE, psyche)
    tools = work / "browser-tools"
    run("npm", "install", "--prefix", tools, "--no-audit", "--no-fund", "playwright@1.64.1")
    run(tools / "node_modules/.bin/playwright", "install", "chromium", "webkit")
    baseline = work / "baseline"
    run("bash", compass / "scripts/qualify-project-read.sh", "--prepare-live", baseline)
    require(output("git", "rev-parse", "HEAD", cwd=baseline / "sdk") == BASE, "Unexpected SDK control")
    qualify(compass, baseline / "cave", baseline / "sdk", baseline / "consumer", work / "control", tools)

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
    qualify(compass, baseline / "cave", ROOT, consumer, work / "candidate-results", tools)

    target = next(line.split()[1] for line in output("rustc", "-vV", cwd=psyche).splitlines() if line.startswith("host:"))
    archive = work / "profile.tar.gz"
    run("python3", psyche / "profiles/first-build-profile/kit.py", "build", "--target", target,
        "--source", PSYCHE, "--archive", archive, cwd=psyche)
    kit = work / "profile"
    kit.mkdir()
    run("tar", "-xzf", archive, "-C", kit)
    print("Psyche", PSYCHE, "native kit SHA-256", hashlib.sha256(archive.read_bytes()).hexdigest(), flush=True)
    shutil.copyfile(ROOT / "conformance/psyche-compass/intent.mjs", consumer / "intent.mjs")
    run("node", "intent.mjs", kit, PSYCHE, target, cwd=consumer)
    print("PASS Psyche experimental intent and Compass Project read", flush=True)


if __name__ == "__main__":
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="sdk-psyche-compass-") as directory:
        main(Path(directory).resolve())
