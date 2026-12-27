"""python3 .github/secret-guard/test_check.py. Only invented values, in a repository made for it and thrown away."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import check  # noqa: E402

CASES = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
bad = []


def see(name, right):
    if not right:
        bad.append(name)
        print("FAILED", name)


for where in ("text", "code"):
    for rule, pieces in CASES["refused"] + CASES[f"refused_in_{where}"]:
        see(f"{where}: {rule} is refused", rule in [one[0] for one in check.found("".join(pieces), where)])
        see(f"{where}: {rule} said to be an example is fine or still refused, and never breaks", isinstance(check.found("".join(pieces) + "EXEMPLO", where), list))
    for text in CASES["fine"]:
        see(f"{where}: fine: {text}", not check.found(text, where))

VALUE = "".join(next(p for r, p in CASES["refused"] if r == "ai-hook"))
SECRET = VALUE.split("webhook/")[1].strip("`")


def run(*args, text=None, cwd=None):
    return subprocess.run(args, input=text, capture_output=True, text=True, cwd=cwd)


with tempfile.TemporaryDirectory() as home:
    os.environ.update(HOME=home, GIT_CONFIG_NOSYSTEM="1", GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t")
    there, far = Path(home) / "work", Path(home) / "far.git"
    git = lambda *args: run("git", *args, cwd=there)  # noqa: E731
    run("git", "init", "-q", "--bare", str(far))
    run("git", "init", "-q", "-b", "main", str(there))
    kept = there / ".github" / "secret-guard"
    kept.parent.mkdir()
    subprocess.run(["cp", "-r", str(HERE), str(kept)], check=True)
    subprocess.run(["rm", "-rf", str(kept / "__pycache__")], check=True)
    guard = lambda *args, text=None: run(sys.executable, str(kept / "check.py"), *args, text=text, cwd=there)  # noqa: E731
    git("remote", "add", "origin", str(far)), git("add", "-A"), git("commit", "-qm", "start"), git("push", "-q", "origin", "main")
    see("the guard does not stop itself", guard("files").returncode == 0)
    git("config", "core.hooksPath", ".github/secret-guard/hooks")

    (there / "spec.md").write_text(f"# Spec\n\n- URL: {VALUE}\n")
    git("add", "-A")
    seen = guard("staged")
    see("staged: refused, with the place", seen.returncode == 1 and "spec.md:3: endereco que acorda uma IA" in seen.stdout)
    see("the value is never said", SECRET not in seen.stdout + seen.stderr)
    see("the hook stops the commit", git("commit", "-qm", "leak").returncode != 0)

    git("checkout", "-qb", "work"), git("commit", "-qnm", "leak"), (there / "spec.md").write_text("# Spec\n"), git("commit", "-qnam", "take it out")
    seen = guard("range", "main", "work")
    see("range: what was taken out later is still seen", seen.returncode == 1 and SECRET not in seen.stdout + seen.stderr)
    pushed = git("push", "origin", "work")
    see("the hook stops the push", pushed.returncode != 0 and SECRET not in pushed.stdout + pushed.stderr)
    see("nothing arrived", "work" not in run("git", "branch", cwd=far).stdout)

    git("checkout", "-qB", "clean", "main"), (there / "ok.md").write_text("webhook do Grok Build, na pagina da central\n"), git("add", "-A"), git("commit", "-qm", "clean")
    see("a clean push goes", git("push", "-q", "origin", "clean").returncode == 0 and "clean" in run("git", "branch", cwd=far).stdout)
    git("commit", "-q", "--allow-empty", "-nm", f"see {VALUE}")
    see("a message of a commit is looked at", guard("range", "main", "clean").returncode == 1)
    git("checkout", "-qB", "binary", "main"), (there / ".gitattributes").write_text("*.dat binary\n"), (there / "x.dat").write_text(VALUE + "\n"), git("add", "-A"), git("commit", "-qnm", "x")
    see("a file that calls itself binary is looked at", guard("range", "main", "binary").returncode == 1)
    git("checkout", "-qB", "odd", "main"), (there / "d.md").write_text(f"++ b/fake\n{VALUE}\n"), git("add", "-A"), git("commit", "-qnm", "x")
    see("a line that looks like a heading of a patch hides nothing", "d.md:2" in guard("range", "main", "odd").stdout)
    git("checkout", "-qB", "one", "main"), git("commit", "-q", "--allow-empty", "-m", "one"), git("checkout", "-qB", "two", "main"), git("commit", "-q", "--allow-empty", "-m", "two")
    git("merge", "-q", "--no-commit", "--no-ff", "one"), (there / "m.md").write_text(VALUE + "\n"), git("add", "-A"), git("commit", "-qnm", "merge")
    see("what a merge brings by hand is looked at", guard("range", "main", "two").returncode == 1)
    git("checkout", "-qf", "main")
    for at, (name, pieces) in enumerate(CASES["fixed_refused"] + [[name, [text]] for name, text in CASES["fixed_fine"]]):
        file, wrong = there / f"case{at}" / name, at < len(CASES["fixed_refused"])
        file.parent.mkdir(parents=True), file.write_text("".join(pieces) + "\n")
        seen = guard("fixed", str(file.relative_to(there)))
        see(f"fixed: {name} number {at} is {'refused' if wrong else 'fine'}", seen.returncode == int(wrong) and seen.stderr.count("Traceback") == 0)
        see(f"fixed: {name} number {at} says no value", not wrong or len(pieces) < 3 or not any(len(one) == 8 and one in seen.stdout + seen.stderr for one in pieces))
        if not wrong:
            subprocess.run(["git", "add", "-f", str(file)], cwd=there, check=True)
    see("fixed: a tree with only variables passes", guard("fixed").returncode == 0)
    git("add", "-Af")
    see("fixed: the hook stops the commit", git("commit", "-qm", "fixed").returncode != 0 and guard("fixed").returncode == 1)
    see("text: refused and fine", guard("text", text=f"olha {VALUE}").returncode == 1 and guard("text", text="tudo certo").returncode == 0)
    see("a range that does not exist is not a yes", guard("range", "main", "nothing").returncode != 0)
    see("deleting a branch far away is not stopped", git("push", "-q", "origin", ":clean").returncode == 0)

target = HERE.parents[1] / "_cloud/supabase/functions/central/secrets.ts"
if target.exists():
    see("the list of the central is the one of patterns.json", target.read_text(encoding="utf-8") == check.typescript())
print(f"{len(bad)} failed" if bad else "all passed")
sys.exit(bool(bad))
