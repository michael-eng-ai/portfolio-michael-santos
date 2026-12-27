"""Stops keys, and addresses that work as a key, before they leave. Says the place and the kind, and never the value. Python only, nothing to install.

  check.py staged             what is about to be committed
  check.py push               what is about to be pushed (the pre-push hook gives the commits)
  check.py range BASE HEAD    every commit between the two, because one that was taken out later is still in the history
  check.py text [FILE]        a text before it is posted, such as the body of a pull request
  check.py files [PATH...]    files as they are now
  check.py fixed [PATH...]    fixed values where a variable belongs, and files that hold keys, in the files as they are now
  check.py fixed --staged     the same, only in what is about to be committed
  check.py ts FILE            writes the list for the function central; with --same only sees if it is up to date
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
LIST = json.loads((HERE / "patterns.json").read_text(encoding="utf-8"))
EXAMPLE = re.compile(LIST["examples"], re.I)
RULES = [(one["id"], one["name"], one.get("where"), re.compile(one["regex"], re.A | (re.I if one.get("where") == "code" else 0))) for one in LIST["patterns"]]
FIXED = LIST["fixed"]
NEVER, SETTINGS, CODE, SKIPPED = (re.compile(FIXED[one], re.I) for one in ("never", "settings", "code", "skipped"))
VARIABLE = re.compile(FIXED["variable"])
NAME = rf"(?<![A-Za-z0-9]){FIXED['names']}"
IN_SETTINGS = re.compile(rf"""^\s*(?:-\s+)?(?:export\s+|ENV\s+|ARG\s+)?["']?({NAME})["']?\s*[:=]\s*(["']?)([^\s"'#]+)\2""", re.I)
IN_CODE = re.compile(rf"""({NAME})["']?\]?\s*(?::\s*[A-Za-z]+\s*)?[:=]\s*(["'`])([^\s"'`]{{8,}})\2""", re.I)
IN_JSON = re.compile(rf"""["'](?:name|key)["']\s*:\s*["']((?:x-)?{FIXED['names']}|(?:[\w]+-)*authorization)["']\s*,\s*["']value["']\s*:\s*(["'])([^"']{{8,}})\2""", re.I)
# Invented values of old commits, by their mark. Whoever adds one proves in the review that it opens nothing.
INVENTED = set(LIST["invented"])
ZERO = "0" * 40
ADVICE = """
Nada foi enviado. Tire o valor e escreva so o nome dele e onde fica guardado, como "webhook do Grok Build, na pagina da central".
Se ele ja saiu daqui alguma vez, tirar nao basta: avise o dono, sem repetir o valor, para trocar no mesmo dia.
Se for um exemplo, escreva EXEMPLO dentro do proprio valor."""

PLACES = """
A chave fica no cofre do lugar que usa: Secrets do GitHub, variaveis do Railway ou da Vercel, ou o cofre do Supabase.
No codigo entra so o nome da variavel. Num arquivo de exemplo, deixe o valor vazio ou escreva EXEMPLO dentro dele."""


def plain(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)).lower()


def found(text, where):
    """The kinds in this text. An example is let through only when the word is inside the value itself."""
    kinds = []
    for name, label, only, rule in RULES:
        if only and only != where:
            continue
        looked = plain(text) if only == "text" else text
        if any(not EXAMPLE.search(m.group(0)) and hashlib.sha256(m.group(0).encode()).hexdigest() not in INVENTED for m in rule.finditer(looked)):
            kinds.append((name, label))
    return kinds


def fixed(path):
    """Where this file holds a value that belongs in a variable. Only the place and the name of the variable."""
    if NEVER.search(path):
        yield path, "este arquivo guarda chaves e nao pode ficar no repositorio"
        return
    settings = bool(SETTINGS.search(path))
    if SKIPPED.search(path) or not settings and not CODE.search(path):
        return
    text = Path(path).read_bytes().decode("utf-8", "replace")
    held = [(at, m) for at, line in enumerate(text.split("\n"), 1) for m in (IN_SETTINGS.finditer(line) if settings else IN_CODE.finditer(line))]
    held += [(text.count("\n", 0, m.start()) + 1, m) for m in IN_JSON.finditer(text)]
    for at, m in held:
        name, value = m.group(1), m.group(3)
        if VARIABLE.search(value) or EXAMPLE.search(value) or hashlib.sha256(value.encode()).hexdigest() in INVENTED:
            continue
        if settings or re.search(r"[A-Za-z]", value) and re.search(r"\d", value) or re.search(r"[a-z]", value) and re.search(r"[A-Z]", value):
            yield f"{path}:{at}", f"valor fixo em {name}, onde deveria ter uma variavel"


def git(*args):
    done = subprocess.run(["git", *args], capture_output=True)
    if done.returncode:
        sys.exit(f"check.py: git {args[0]} failed, so nothing was checked")
    return done.stdout.decode("utf-8", "replace")


def added(patch, commit=""):
    """The lines that a patch adds, with the file and the number of each one."""
    path, number, inside = "", 0, False
    for line in patch.split("\n"):
        if line.startswith("diff --git "):
            path, inside = "", False
        elif not inside and line.startswith("+++ "):
            path = line[4:].strip().strip('"').removeprefix("b/")
        elif line.startswith("@@"):
            inside, number = True, int(re.search(r"\+(\d+)", line).group(1)) - 1
        elif inside and line.startswith("+"):
            number += 1
            yield f"{commit}{path}:{number}", line[1:]
        elif inside and line.startswith(" "):
            number += 1


def lines(text, name):
    return ((f"{name}:{at}", one) for at, one in enumerate(text.split("\n"), 1))


def commits(names):
    for name in names:
        short = name[:7]
        yield from lines(git("log", "-1", "--format=%B", name), f"{short} mensagem do commit")
        # -m, so that what a merge brings in by hand is seen too. --text, so that a file that says it is binary is not a way around.
        yield from added(git("show", "-m", "--first-parent", "--format=", "--unified=0", "--no-color", "--no-ext-diff", "--no-textconv", "--text", "--src-prefix=a/", "--dst-prefix=b/", name), f"{short} ")


def pushed():
    names = []
    for line in sys.stdin.read().splitlines():
        _, new, _, old = line.split()
        if new != ZERO:
            names += git("rev-list", new, "--not", "--remotes", *([old] if old != ZERO and subprocess.run(["git", "cat-file", "-e", old], capture_output=True).returncode == 0 else [])).split()
    return list(dict.fromkeys(names))


def typescript():
    rows = ",\n".join("  " + json.dumps([one["id"], one["kind"], one["regex"], one.get("where") == "text"], ensure_ascii=False) for one in LIST["patterns"] if one.get("where") != "code")
    return ("// Made by .github/secret-guard/check.py from patterns.json. Change it there, and never here.\n"
            f"export const EXAMPLES = {json.dumps(LIST['examples'], ensure_ascii=False)};\n"
            "/** The name, the kind, the pattern, and if it is looked for in the text without accents and capitals. */\n"
            f'export const PATTERNS: [string, "key" | "address", string, boolean][] = [\n{rows},\n];\n')


def main(args):
    what, rest = (args or [""])[0], args[1:]
    if what == "ts":
        target = Path(rest[0])
        if "--same" in rest:
            sys.exit(0 if target.read_text(encoding="utf-8") == typescript() else f"check.py: {target} is not the one of patterns.json")
        target.write_text(typescript(), encoding="utf-8")
        return
    if what == "fixed":
        listing = ["diff", "--cached", "--name-only", "-z"] if rest == ["--staged"] else ["ls-files", "-z"]
        if not rest or rest == ["--staged"]:
            os.chdir(git("rev-parse", "--show-toplevel").strip())
            rest = git(*listing).split("\0")
        bad = [pair for one in rest if one and Path(one).is_file() for pair in fixed(one)]
        for place, why in bad:
            print(f"{place}: {why}")
        if bad:
            sys.exit(PLACES)
        print("Nenhum valor fixo onde deveria ter uma variavel.")
        return
    where = "code"
    if what == "staged":
        source = added(git("diff", "--cached", "--unified=0", "--no-color", "--no-ext-diff", "--no-textconv", "--text", "--src-prefix=a/", "--dst-prefix=b/"))
    elif what == "push":
        source = commits(pushed())
    elif what == "range" and len(rest) == 2:
        source = commits(git("rev-list", f"{rest[0]}..{rest[1]}").split())
    elif what == "text":
        where, source = "text", lines(Path(rest[0]).read_text(encoding="utf-8") if rest else sys.stdin.read(), "texto")
    elif what == "files":
        if not rest:
            os.chdir(git("rev-parse", "--show-toplevel").strip())
        names = rest or [one for one in git("ls-files", "-z").split("\0") if one]
        source = (pair for one in names if Path(one).is_file() for pair in lines(Path(one).read_bytes().decode("utf-8", "replace"), one))
    else:
        sys.exit(__doc__)
    bad = [(place, label) for place, line in source for _, label in found(line, where)]
    for place, label in bad:
        print(f"{place}: {label}")
    if bad:
        sys.exit(ADVICE)
    print("Nenhuma chave e nenhum endereco secreto.")


if __name__ == "__main__":
    main(sys.argv[1:])
