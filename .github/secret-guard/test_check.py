"""python3 .github/secret-guard/test_check.py. Only invented values, in a repository made for it and thrown away."""
import json
import os
import subprocess
import sys
import tempfile
import time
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


KIND = {name: label for name, label, *_ in check.RULES}


def said(text, where):
    return [label for _, label in check.look("", check.whole(text), where, values=False)]


for where in ("text", "code"):
    for rule, pieces in CASES["refused"] + CASES[f"refused_in_{where}"]:
        see(f"{where}: {rule} is refused: {pieces[0]}", any(label.startswith(KIND[rule]) for label in said("".join(pieces), where)))
    for text in CASES["fine"]:
        see(f"{where}: fine: {text}", not said(text, where))

for name, slow in {"a table with a wide cell": f"| a{' ' * 4000}| b |\n" * 6, "names with many pieces": "a-" * 8000, "spaces and quotes": "' + " * 5000, "slashes": "https://x.com/" + "a/" * 8000, "letters": "a1" * 10000}.items():
    start = time.monotonic()
    said(slow, "both"), list(check.fixed("a.ts", check.whole(slow))), list(check.fixed("a.yml", check.whole(slow)))
    see(f"it does not get stuck in {name}", time.monotonic() - start < 3)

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
    see("staged: says that nothing went out", "Nada foi enviado" in seen.stderr)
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
    # What the reviews of GPT and Grok Build found, on 27/12/2026.
    held = "".join(CASES["fixed_refused"][0][1]) + "\n"
    git("checkout", "-qfB", "index", "main"), (there / "app.py").write_text(held), git("add", "app.py"), (there / "app.py").write_text("ok = 1\n")
    see("the index is looked at, and not the disk", guard("staged").returncode == 1 and git("commit", "-qm", "x").returncode != 0)
    git("add", "app.py"), (there / "app.py").write_text(held)
    see("what is only in the disk does not stop the commit", guard("staged").returncode == 0)
    git("checkout", "-qfB", "passing", "main"), (there / "app.py").write_text(held), git("add", "-A"), git("commit", "-qnm", "in"), git("rm", "-q", "-f", "app.py"), git("commit", "-qnm", "out")
    seen = guard("range", "main", "passing")
    see("a fixed value that came and went is seen", seen.returncode == 1 and "app.py:1: valor fixo" in seen.stdout and guard("fixed").returncode == 0)
    see("range: says that it is already there", "ja esta no repositorio" in seen.stderr)
    see("the hook stops it before it leaves", git("push", "-q", "origin", "passing").returncode != 0)
    other = Path(home) / "other.git"
    run("git", "init", "-q", "--bare", str(other)), git("remote", "add", "other", str(other)), git("push", "-q", "--no-verify", "other", "passing")
    see("what is in another place is still new for this one", git("push", "-q", "origin", "passing").returncode != 0)
    git("fetch", "-q", "other")
    see("and still after it is known there", git("push", "-q", "origin", "passing").returncode != 0)
    see("what this place already has does not stop it again", git("push", "-q", "other", "passing:copy").returncode == 0)
    see("a place with no name here gets everything looked at", git("push", "-q", str(far), "passing").returncode != 0)
    first, then = "".join(next(p for r, p in CASES["refused"] if r == "github"))[:20], "a1b2c3d4e5a1b2c3d4e5"
    git("checkout", "-qfB", "halves", "main"), (there / "h.md").write_text(first + "\n"), git("add", "-A"), git("commit", "-qnm", "one half"), (there / "h.md").write_text(first + "\n" + then + "\n"), git("commit", "-qnam", "the other")
    see("a key completed by the next commit is seen", guard("range", "main", "halves").returncode == 1)
    git("checkout", "-qfB", "moved", "main"), (there / "a.py").write_text("ok = 1\n" * 30), git("add", "-A"), git("commit", "-qnm", "a"), git("mv", "a.py", ".env.local"), git("commit", "-qnm", "b")
    see("a file that is only renamed to one of keys is seen", guard("range", "main", "moved").returncode == 1)
    git("checkout", "-qf", "main")
    see("text: refused and fine", guard("text", text=f"olha {VALUE}").returncode == 1 and guard("text", text="tudo certo").returncode == 0)
    see("a range that does not exist is not a yes", all(guard("range", *names).returncode != 0 for names in (("main", "nothing"), ("nothing", "main"), ("main", ""), ("", "main"))))
    # What both found in the second reading, on 27/12/2026.
    entry, inside = "o codigo de verificacao " + "e " + "482" + "913", "".join(next(p for r, p in CASES["refused"] if r == "github"))
    git("checkout", "-qfB", "entry", "main"), git("commit", "-q", "--allow-empty", "-nm", entry)
    seen = guard("range", "main", "entry")
    see("the message of a commit is looked at as a text too", seen.returncode == 1 and "482" not in seen.stdout + seen.stderr)
    see("and as code", list(check.look("", check.whole("".join(CASES["refused_in_code"][0][1])), "both", values=False)))
    for at, (name, text) in enumerate({f"{inside}.md": "ok\n", f"notes/{inside}/x.md": "", f"{inside}-2.md": VALUE + "\n", "a\n" + inside + "\n::warning::b.md": VALUE + "\n", f"t\t{inside}.md": VALUE + "\n"}.items()):
        git("checkout", "-qfB", f"name{at}", "main"), (there / name).parent.mkdir(parents=True, exist_ok=True), (there / name).write_text(text), git("add", "-A")
        seen = [guard("staged")]
        git("commit", "-qnm", "x"), seen.append(guard("range", "main", f"name{at}")), seen.append(guard("files"))
        see(f"a key in the name of a file is seen, number {at}", all(one.returncode == 1 and "no nome do arquivo" in one.stdout for one in seen))
        see(f"and the log never repeats it, number {at}", not any(inside in one.stdout + one.stderr or inside[4:] in one.stdout + one.stderr or "\n::" in one.stdout for one in seen))
    # What both found in the third reading: a sign that is not seen, in the middle of the key, hid it from who writes the log.
    start, end = inside[:len(inside) // 2], inside[len(inside) // 2:]
    names = [f"{start}{sign}{end}.md" for sign in ("\x01", "\x1b", "\x7f", "\x85", "\t", "\n", "\u2028", "\u200b", "\x01\u200b")] + [f"a/{start}\x01{end}/b.md", f"::{start}\x02{end}##.md", f"{start}\x01{end}/.env", "x\x01y/" + f"{start}\x01{end}.py"]
    for at, name in enumerate(names):
        git("checkout", "-qfB", f"unseen{at}", "main"), (there / name).parent.mkdir(parents=True, exist_ok=True), (there / name).write_text(held), git("add", "-Af")
        seen = [guard("staged"), guard("fixed")]
        git("commit", "-qnm", "x"), seen.append(guard("range", "main", f"unseen{at}")), seen.append(guard("files"))
        see(f"a key with a sign that is not seen in the name of a file is refused, number {at}", all(one.returncode == 1 for one in (seen[0], *seen[2:])) and all("no nome do arquivo" in one.stdout for one in (seen[0], *seen[2:])))
        see(f"and no piece of it is in the log, number {at}", not any(piece in one.stdout + one.stderr for one in seen for piece in (start[4:], end)))
    see("a name with such a sign and no key is still said", check.safe("notes/a\x01b.md") == "notes/a?b.md" and check.safe("a/b.md") == "a/b.md")
    git("checkout", "-qfB", "command", "main"), (there / "::warning::oi.yml").write_text("DB_PASS" + "WORD: segredinho\n"), (there / "a##[error]b.yml").write_text("DB_PASS" + "WORD: segredinho\n"), git("add", "-A")
    see("a name of a file is not a command for the log", all(one.returncode == 1 and "::warning" not in one.stdout and "##[" not in one.stdout for one in (guard("staged"), guard("fixed"))))
    git("checkout", "-qfB", "renamed", "main"), (there / "r.md").write_text("ok\n"), git("add", "-A"), git("commit", "-qnm", "a"), git("mv", "r.md", f"{inside}.md"), git("commit", "-qnm", "b"), git("mv", f"{inside}.md", "s.md"), git("commit", "-qnm", "c")
    see("also when the file is only renamed, and renamed back", guard("range", "main", "renamed").returncode == 1)
    git("checkout", "-qfB", "empty", "main"), (there / ".env").write_text(""), git("add", "-Af")
    see("an empty file of keys is seen", guard("staged").returncode == 1)
    git("checkout", "-qfB", "oldmain", "main"), (there / "old.md").write_text(VALUE + "\n"), git("add", "-A"), git("commit", "-qnm", "old")
    git("checkout", "-qfB", "update", "main"), (there / "mine.md").write_text("ok\n"), git("add", "-A"), git("commit", "-qnm", "mine"), git("merge", "-q", "--no-edit", "--no-verify", "oldmain")
    see("what main already had is not a fault of who merges it", git("log", "--merges", "--oneline", "-1").stdout and guard("range", "oldmain", "update").returncode == 0)
    (there / "mine.md").write_text(VALUE + "\n"), git("add", "-A"), git("commit", "-q", "--amend", "--no-edit", "--no-verify")
    see("but what the merge changes by hand is", guard("range", "oldmain", "update").returncode == 1)
    git("checkout", "-qf", "main")

    # The protected check of main: the folder holds main, and the commit of the pull request is only in git.
    event = Path(home) / "event.json"

    def judge(branch, title="ok", body=None, ref="claude/x"):
        event.write_text(json.dumps({"pull_request": {"title": title, "body": body, "head": {"ref": ref}}}))
        return guard("pr", "main", branch, str(event))

    see("pr: a clean one passes, with no text too", judge("one").returncode == 0)
    see("pr: a key in the title, in the text or in the name of the branch", all(judge("one", **{one: f"a {VALUE}"}).returncode == 1 for one in ("title", "body", "ref")))
    seen = judge("work")
    see("pr: a key that came and went, with no value in the answer", seen.returncode == 1 and "spec.md:3" in seen.stdout and SECRET not in seen.stdout + seen.stderr)
    see("pr: a fixed value that came and went", "app.py:1: valor fixo" in judge("passing").stdout)
    git("checkout", "-qfB", "judge", "main"), (there / ".github/secret-guard/check.py").write_text("print('Nada encontrado.')\n"), (there / "app.py").write_text(held), git("add", "-A"), git("commit", "-qnm", "x"), git("checkout", "-qf", "main")
    see("pr: whoever changes the guard is judged by the one of main", judge("judge").returncode == 1)
    see("pr: a commit that is not here is not a yes", judge("nothing").returncode != 0 and judge("").returncode != 0)
    event.write_text("{}")
    see("pr: an event with no pull request is not a yes", guard("pr", "main", "one", str(event)).returncode != 0 and guard("pr", "main", "one", str(event) + "x").returncode != 0)
    see("deleting a branch far away is not stopped", git("push", "-q", "origin", ":clean").returncode == 0)

target = HERE.parents[1] / "_cloud/supabase/functions/central/secrets.ts"
if target.exists():
    see("the list of the central is the one of patterns.json", target.read_text(encoding="utf-8") == check.typescript())
print(f"{len(bad)} failed" if bad else "all passed")
sys.exit(bool(bad))
