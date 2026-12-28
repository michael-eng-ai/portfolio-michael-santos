"""Stops keys, and addresses that work as a key, before they leave. Says the place and the kind, and never the value. Python only, nothing to install.

  check.py staged             what is about to be committed, as it is in the index and not in the disk
  check.py push REMOTE        what is about to be pushed and REMOTE does not have (the pre-push hook gives the commits)
  check.py range BASE HEAD    every commit between the two, because one that was taken out later is still in the history
  check.py pr BASE HEAD EVENT the same, and the title, the text and the branch of the pull request, from the file of the event.
                              It reads only what is in git and never the folder, so the code of main can judge a commit that is not checked out.
                              These four look for keys and secret addresses, for fixed values and for files that hold keys.
  check.py text [FILE]        a text before it is posted, such as the body of a pull request
  check.py files [PATH...]    keys and secret addresses in the files as they are now
  check.py fixed [PATH...]    fixed values where a variable belongs, and files that hold keys, in the files as they are now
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
EXAMPLE, SCAFFOLD, FILLER = (re.compile(LIST[one], re.I | re.A) for one in ("examples", "scaffold", "filler"))
RULES = [(one["id"], one["name"], one["kind"], one.get("where"), re.compile(one["regex"], re.A | (re.I if one.get("where") == "code" else 0))) for one in LIST["patterns"]]
FIXED = LIST["fixed"]
NEVER, SETTINGS, CODE, SKIPPED = (re.compile(FIXED[one], re.I) for one in ("never", "settings", "code", "skipped"))
VARIABLE = re.compile(FIXED["variable"])
NAME = rf"(?<![A-Za-z0-9]){FIXED['names']}"
IN_SETTINGS = re.compile(rf"""^\s*(?:-\s+)?(?:export\s+|ENV\s+|ARG\s+)?["']?({NAME})["']?\s*[:=]\s*(?:(["'])(.*?)\2|([^\s"'#][^#\n]*))""", re.I)
IN_CODE = re.compile(rf"""({NAME})["']?\]?\s*(?::\s*[A-Za-z]+\s*)?[:=]\s*(["'`])([^\s"'`]{{8,}})\2""", re.I)
IN_JSON = re.compile(rf"""["'](?:name|key)["']\s*:\s*["']((?:x-)?{FIXED['names']}|(?:[\w]+-)*authorization)["']\s*,\s*["']value["']\s*:\s*(["'])([^"']{{8,}})\2""", re.I)
# Invented values of old commits, by their mark. Whoever adds one proves in the review that it opens nothing.
INVENTED = set(LIST["invented"])
ZERO = "0" * 40
# What a person does not see and that would hide a key: the same signs that door.ts takes out.
UNSEEN = re.compile("[\0-\x08\x0b-\x1f\x7f-\x9f\xad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb\U000e0000-\U000e0fff\u2800\U0001d173-\U0001d17a]")
# What could break a line of a log.
CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]")
AFTER = """
Tire o valor e escreva so o nome dele e onde fica guardado, como "webhook do Grok Build, na pagina da central".
Se for um exemplo, escreva EXEMPLO no lugar do valor, e nao ao lado dele."""
ADVICE = "\nNada foi enviado." + AFTER
ADVICE_TEXT = "\nNao publique este texto." + AFTER
ADVICE_LATE = "\nIsto ja esta no repositorio. Se for de verdade, tirar nao basta: avise o dono, sem repetir o valor, para trocar no mesmo dia." + AFTER
PLACES = """
A chave fica no cofre do lugar que usa: Secrets do GitHub, variaveis do Railway ou da Vercel, ou o cofre do Supabase.
No codigo entra so o nome da variavel. Num arquivo de exemplo, deixe o valor vazio ou escreva EXEMPLO dentro dele."""


def plain(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)).lower()


def example(value, kind=None):
    """Said to be an example in the place of the secret itself, and with nothing else there: the known start and a few plain words do not count."""
    rest, held = EXAMPLE.sub(" ", value), value if kind is None else SCAFFOLD.sub("", value, count=1)
    if EXAMPLE.search(held) and not (kind is None and "://" in value):
        return len(re.findall(r"[A-Za-z0-9]", FILLER.sub(" ", EXAMPLE.sub(" ", held)))) < 8
    # Only the host is an example, or a whole address in a setting.
    return kind != "key" and rest != value and sum(len(one) for one in re.findall(r"[A-Za-z0-9]{3,}", rest) if re.search(r"\d", one) and re.search(r"[A-Za-z]", one) or re.search(r"[a-z][A-Z]", one)) < 8


def even(text):
    """An address reads the same in capitals, with its slashes written in code and with signs in it that nobody sees."""
    text = re.sub("[\xa0\u1680\u2000-\u200a\u202f\u205f\u3000]", " ", UNSEEN.sub("", text))
    return re.sub(r"https?://[^\s/]*", lambda m: m.group(0).lower(), re.sub("%2f", "/", re.sub("%3a", ":", text, flags=re.I), flags=re.I), flags=re.I)


def ended(text, signs=""):
    """Without what closes a piece of a text in code: spaces, a sign that goes on in the next line, and one quote."""
    text = text.rstrip()
    text = (text[:-1] if text[-1:] in ("+", "\\") else text).rstrip().rstrip(signs or None)
    return (text[:-1] if text[-1:] in ('"', "'", "`") else text).rstrip()


def joined(first, then):
    """The two lines as one, when the second is only the rest of a key or of an address. None when it is not."""
    first, then = UNSEEN.sub("", first), UNSEEN.sub("", then)
    start, rest = ended(first), re.sub(r"""^\s*(?:[-*>|+]\s+)*["'`]?""", "", then)
    rest = ended(rest, ";)")
    whole = re.search(r"[\w:=/.+-]$", start, re.A) and re.fullmatch(r"[A-Za-z0-9+/=_.~:%-]{6,}", rest)
    return start + rest if whole and (re.search(r"\d", rest) or re.search(r"[a-z]", rest) and re.search(r"[A-Z]", rest)) else None


def found(text, where):
    """The kinds in this text. "both" is for what is read as text and as code, such as the message of a commit and the name of a file."""
    kinds, text = [], even(text)
    for name, label, kind, only, rule in RULES:
        if only and where not in (only, "both"):
            continue
        looked = plain(text) if only == "text" else text
        if any(not example(m.group(0), kind) and hashlib.sha256(m.group(0).encode()).hexdigest() not in INVENTED for m in rule.finditer(looked)):
            kinds.append((name, label))
    return kinds


def fixed(path, block):
    """Where this file holds a value that belongs in a variable. Only the place and the name of the variable."""
    settings = bool(SETTINGS.search(path))
    if SKIPPED.search(path) or not settings and not CODE.search(path):
        return
    held = [(at, m) for at, line, new in block if new for m in (IN_SETTINGS.finditer(line) if settings else IN_CODE.finditer(line))]
    text = "\n".join(line for _, line, _ in block)
    for m in IN_JSON.finditer(text):
        first, last = text.count("\n", 0, m.start()), text.count("\n", 0, m.end())
        if any(new for _, _, new in block[first:last + 1]):
            held.append((block[first][0], m))
    for at, m in held:
        name, value = m.group(1), next((one for one in m.groups()[2:] if one is not None), "").strip()
        if VARIABLE.search(value) or example(value) or hashlib.sha256(value.encode()).hexdigest() in INVENTED:
            continue
        if settings or re.search(r"[A-Za-z]", value) and re.search(r"\d", value) or re.search(r"[a-z]", value) and re.search(r"[A-Z]", value):
            yield at, f"valor fixo em {safe(name)}, onde deveria ter uma variavel"


def in_name(path):
    """The kinds in the name of a file, as it is and without the signs that are not seen in it. Who refuses it and who writes it in a log ask here."""
    return list(dict.fromkeys(found(path, "both") + found(CONTROL.sub("", path), "both")))


def named(path, leaks=True, values=True):
    """What is wrong in the name of the file itself, also of an empty one."""
    if leaks:
        yield from (f"{label}, no nome do arquivo" for _, label in in_name(path))
    if values and NEVER.search(path):
        yield "este arquivo guarda chaves e nao pode ficar no repositorio"


def safe(path):
    """The name as it may be written in a log: a piece that holds a key is taken out, and nothing in it can start a line."""
    kept = "/".join("[nome retirado]" if in_name(one) else one for one in path.split("/"))
    said = CONTROL.sub("?", kept.replace("::", "?").replace("##", "?"))
    return "[nome retirado]" if in_name(kept) or in_name(said) else said


def look(path, block, where, leaks=True, values=True):
    """What is wrong in lines that come one after the other. Each one is (number, text, if it is new). A key split in lines is seen as one."""
    if values and NEVER.search(path):
        return  # named() says it, for the whole file
    if leaks:
        for i, (at, line, new) in enumerate(block):
            seen = {label for _, label in found(line, where)}
            if new:
                yield from ((at, label) for label in sorted(seen))
            whole, any_new = line, new
            for number, then, also in block[i + 1:i + 5]:
                whole, any_new = joined(whole, then), any_new or also
                if not whole:
                    break
                more = {label for _, label in found(whole, where)} - seen - ({label for _, label in found(then, where)})
                if any_new:
                    yield from ((at, f"{label}, em mais de uma linha") for label in sorted(more))
                seen |= more
    if values:
        yield from fixed(path, block)


def git(*args):
    done = subprocess.run(["git", "-c", "core.quotePath=false", *args], capture_output=True)
    if done.returncode:
        sys.exit(f"check.py: git {args[0]} failed, so nothing was checked")
    return done.stdout.decode("utf-8", "replace")


# Some lines around, so that a key completed in another commit is seen. --text, so that a file that says it is binary is not a way around.
PATCH = ["--unified=4", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "--text", "--src-prefix=a/", "--dst-prefix=b/"]


def blocks(patch):
    """The pieces of a patch: the file, and its lines as (number, text, if it is new)."""
    path, block, inside, number = "", [], False, 0
    for line in patch.split("\n"):
        if line.startswith("diff --git ") or line.startswith("@@"):
            if path and any(new for _, _, new in block):
                yield path, block
            block, inside = [], line.startswith("@@")
            if inside:
                number = int(re.search(r"\+(\d+)", line).group(1)) - 1
            else:
                path = ""
        elif not inside and line.startswith("+++ "):
            path = line[4:].rstrip("\t")
            if path.startswith('"'):  # git writes an odd name with escapes
                path = re.sub(r'\\([0-7]{3}|.)', lambda m: chr(int(m[1], 8)) if len(m[1]) == 3 else dict(zip("abfnrtv", "\a\b\f\n\r\t\v")).get(m[1], m[1]), path[1:-1])
            path = path.removeprefix("b/")
        elif inside and line[:1] in ("+", " "):
            number += 1
            block.append((number, line[1:], line[0] == "+"))
    if path and any(new for _, _, new in block):
        yield path, block


def names(*args):
    """The files that a change leaves there: new, changed, only renamed or empty."""
    return list(dict.fromkeys(one for one in git(*args, "--name-only", "-z", "--no-renames", "--diff-filter=d").split("\0") if one))


def whole(text):
    return [(at, one, True) for at, one in enumerate(text.split("\n"), 1)]


def between(base, head):
    """Every commit that head has and base does not. A name that is empty or not here is an error, and not a range with nothing in it."""
    base, head = (git("rev-parse", "--verify", "--quiet", "--end-of-options", f"{one}^{{commit}}").strip() for one in (base, head))
    return git("rev-list", head, f"^{base}").split()


def words(event):
    """The title, the text and the branch of the pull request, out of the file of the event."""
    try:
        held = json.loads(Path(event).read_text(encoding="utf-8"))["pull_request"]
        return "\n".join([held["title"], held["head"]["ref"], held["body"] or ""])
    except (OSError, ValueError, KeyError, TypeError):
        sys.exit("check.py: this file has no pull request, so nothing was checked")


def commits(which):
    for name in which:
        short = name[:7]
        for at, label in look("", whole(git("log", "-1", "--format=%B", name)), "both", values=False):
            yield f"{short} mensagem do commit:{at}", label
        # Of a merge, only what was changed by hand: what it brings in is in the other commits, or was already there.
        how = ["--remerge-diff"] if len(git("rev-parse", f"{name}^@").split()) == 2 else ["-m", "--first-parent"]
        for path in names("show", *how, "--format=", name):
            yield from ((f"{short} {safe(path)}", label) for label in named(path))
        for path, block in blocks(git("show", *how, "--format=", *PATCH, name)):
            for at, label in look(path, block, "code"):
                yield f"{short} {safe(path)}:{at}", label


def pushed(remote):
    """The commits that this place does not have yet. With a place that has no name here, all of them."""
    new_ones, known = [], remote in git("remote").split()
    for line in sys.stdin.read().splitlines():
        _, new, _, old = line.split()
        if new != ZERO:
            has_old = old != ZERO and subprocess.run(["git", "cat-file", "-e", old], capture_output=True).returncode == 0
            new_ones += git("rev-list", new, *(["--not", f"--remotes={remote}"] if known else []), *([f"^{old}"] if has_old else [])).split()
    return list(dict.fromkeys(new_ones))


def typescript():
    rows = ",\n".join("  " + json.dumps([one["id"], one["kind"], one["regex"], one.get("where") == "text"], ensure_ascii=False) for one in LIST["patterns"] if one.get("where") != "code")
    return ("// Made by .github/secret-guard/check.py from patterns.json. Change it there, and never here.\n"
            f"export const EXAMPLES = {json.dumps(LIST['examples'], ensure_ascii=False)};\n"
            f"export const SCAFFOLD = {json.dumps(LIST['scaffold'], ensure_ascii=False)};\n"
            f"export const FILLER = {json.dumps(LIST['filler'], ensure_ascii=False)};\n"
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
    text = lambda one: Path(one).read_bytes().decode("utf-8", "replace")  # noqa: E731
    advice = ADVICE_LATE
    if what == "staged":
        bad, advice = [(safe(path), label) for path in names("diff", "--cached") for label in named(path)], ADVICE
        bad += [(f"{safe(path)}:{at}", label) for path, block in blocks(git("diff", "--cached", *PATCH)) for at, label in look(path, block, "code")]
    elif what == "push":
        bad, advice = list(commits(pushed(rest[0] if rest else ""))), ADVICE
    elif what == "range" and len(rest) == 2:
        bad = list(commits(between(*rest)))
    elif what == "pr" and len(rest) == 3:
        bad = [(f"titulo, ramo e texto do PR:{at}", label) for at, label in look("", whole(words(rest[2])), "text", values=False)] + list(commits(between(*rest[:2])))
    elif what == "text":
        bad, advice = [(f"texto:{at}", label) for at, label in look("", whole(Path(rest[0]).read_text(encoding="utf-8") if rest else sys.stdin.read()), "text", values=False)], ADVICE_TEXT
    elif what in ("files", "fixed"):
        if not rest:
            os.chdir(git("rev-parse", "--show-toplevel").strip())
        there, only = rest or [one for one in git("ls-files", "-z").split("\0") if one], {"leaks": what == "files", "values": what == "fixed"}
        bad = [(safe(one), label) for one in there for label in named(one, **only)]
        bad += [(f"{safe(one)}:{at}", label) for one in there if Path(one).is_file() for at, label in look(one, whole(text(one)), "code", **only)]
        advice = PLACES if what == "fixed" else advice
    else:
        sys.exit(__doc__)
    for place, label in bad:
        print(f"{place}: {label}")
    if bad:
        sys.exit(advice + PLACES if advice is not PLACES else PLACES)
    print("Nada encontrado.")


if __name__ == "__main__":
    main(sys.argv[1:])
