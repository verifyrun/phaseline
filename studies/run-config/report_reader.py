"""Study adapter for natural-language openings. Never execute reported commands."""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "install-discovery"))
from reader import Source, read as prior  # imported by path under a distinct module name

def decide(report, src, lookup):
    title = report["title"]
    body = re.sub("<!--.*?-->", "", report["body"], flags=re.S).replace("\r", "")
    def has(pattern, text=body):
        return re.search(pattern, text, re.I | re.M)
    def ask(field, step):
        return {"action":"ask", "field":field, "step":step}
    def act(step, evidence):
        return {"action":"advance", "step":step, "evidence":evidence}
    def effective(field):
        receipt = lookup(field)
        if receipt["status"] == "decided":
            return act(f"The failing process selected {receipt['config']} and read {field}={receipt['value']!r}. Compare that value with the required behavior.", receipt)
        if receipt["status"] == "no_failure":
            return act("The identified test passed in this attempt. Inspect the failed attempt separately.", receipt)
        if receipt["status"] == "hold":
            return ask("conflicting_receipts", "Which observation belongs to the actual consumption point? The receipts disagree.")
        return ask(field, f"Which configuration file and effective {field} did the failing process actually use, including overrides?")
    if has(r'timeout\s*\(\s*\d+',body) and has(r'uncomment|parallel|slower',body):
        reply = effective("timeout")
        if reply["action"] == "ask": reply["step"] += " What elapsed time did the same test record?"
        return reply
    if has(r'mocharc|config(?:uration)? file|preset.env', title) and has(r'not working|ignor|doesn.t pass|not picked|no effect|not load',title+" "+body):
        opt = re.findall(r'`([\w.-]+)`',title)
        return effective(next((name for name in opt if name != "mocharc"), "options"))
    if has(r'add .*separator|change.*(?:style|format)',title) and not has(r'(?:desired|expected) output\s*:\s*`',body):
        return ask("expected_output","Can you show the exact desired output for the example so we can check the formatter against it?")
    if has(r'(?:regression|broken|throws)',title) and has(r'(?:\d+\.){2}\d+',body):
        commands = re.findall(r'(?m)^\s*((?:\./[\w/.-]+|npx mocha|pytest|python -m pytest)\s+[^\n`]{2,180})',body)
        if commands and has(r'works in|worked|expected behavior|scenario|on code change',body):
            return act("Replay the reported invocation on the named failing edition and compare the observed failure with the supplied working or expected behavior.",{"invocations":commands[:2]})
    source_checks = [
        (r'browser.*(?:suite|test).*CI',["test/browser/index.html","Makefile","package.json"],r'mocha\.run\(|test-browser|test/browser|browser-test',"Wire this browser suite into CI and require its exit status on the release job."),
        (r'(?:modules|ESM).*older',["lib/utils.js","lib/esm-utils.js"],r'12\.11|has.*esm|supports.*esm|import\(',"Exercise the reported older runtime with its module flag against the version guard and a runtime without module support."),
        (r'stack trace.*(?:right away|immediate)',["lib/reporters/base.js","lib/reporters/spec.js"],r'EVENT_TEST_FAIL|on\(.fail',"Register a reporter for the test-failure event and emit the error stack there, before the end-of-run summary."),
        (r'command.line arguments|process\.argv',["bin/_mocha","lib/cli/options.js","lib/cli/cli.js"],r'process\.argv|yargs',"Use a fixture that records process.argv before application startup. Separate runner flags from the arguments intended for the application and exercise both."),
    ]
    for pattern, paths, needle, step in source_checks:
        if has(pattern,title):
            evidence=src.find(paths,needle)
            if evidence:return act(step,evidence)
    # A dated rule or an actual caller can already answer a report that sounds like a config question.
    if src.repo.endswith("/pytest"):
        evidence_checks = [
            (has(r"makefile",title) and has(r"write_bytes|b['\"]",body), ["src/_pytest/pytester.py"],r"write_text\(source",
             "The helper writes text. Dispatch bytes to a binary writer and check the exact file contents while preserving the text case."),
            (has(r"pytest within pytest|nested.*pytest",title) and has(r"pytest\.main",body), ["doc/en/usage.rst","doc/en/how-to/usage.rst"], r"multiple calls to .*pytest.main.*same process|subsequent calls to .*pytest.main.*same process",
             "The tool invokes pytest inside an existing pytest process. Run the inner invocation in a separate process and compare the handle error."),
            (has(r"(?:ignor|collect)",title) and has(r"test/build/|named [\"]build[\"]",title+" "+body), ["src/_pytest/main.py"],r'^\s*"build",',
             "The default list of directories pytest skips includes build. Override norecursedirs for this suite and check that the intended tests are collected."),
            (has(r"session fixture|fixture.*session",title) and has(r"paramet",body), ["doc/en/fixture.rst","doc/en/how-to/fixtures.rst"],r"when using a parametrized fixture, pytest may invoke",
             "A parameter change can initialize a session fixture again. Put the once-per-session setup in an unparameterized fixture and let the parameterized fixture depend on it."),
            (has(r"unexpected keyword argument",title) and has(r"from_parent\(",body), ["src/_pytest/nodes.py"],r"def from_parent\(cls, parent:.*\*\*kw",
             "The traceback reaches from_parent and names the rejected keyword. Check the plugin node constructor accepts and forwards that keyword to its parent."),
            (has(r"unittest\.TestCase",title+" "+body) and has(r"python_classes|test_classes",body), ["src/_pytest/unittest.py"],r"issubclass\(obj, .*TestCase",
             "unittest subclasses use the TestCase collector. Compare this path with ordinary class-name selection; changing python_classes alone cannot filter the subclass."),
        ]
        for matches,paths,needle,step in evidence_checks:
            if matches:
                evidence=src.find(paths,needle)
                if evidence:return act(step,evidence)
        invocations=[]
        for line in body.splitlines():
            invocation=has(r'`((?:python -m )?pytest [^`]+)`',line)
            header=has(r'rootdir:\s*([^`,]+),\s*(?:configfile|inifile):\s*([^`,]+)',line)
            outcome=has(r'\b(pass(?:ing|ed)?|fail(?:ing|ed)?)\b',line)
            if invocation and header and outcome:
                invocations.append({"command":invocation[1],"root":header[1].strip(),"config":header[2].strip(),"outcome":outcome[1].lower()})
        if len({r["command"] for r in invocations})>1 and len({r["outcome"][:4] for r in invocations})>1:
            return act("Compare the successful and failing invocation at root-directory selection. The opening already reports the config each process selected.",{"invocations":invocations})
        if has(r'not (?:read|load|recogniz)|ignor|not picked up|no effect',title) and has(r'pytest.ini|pyproject.toml|tox.ini|addopts',body):
            return effective("reported option")
        runnable=has(r'^\s*(?:async )?def test_\w+\(',body)
        diagnostic=has(r'AssertionError|TypeError|ValueError|FAILED |ERROR |expected.*(?:result|output)|should (?:pass|fail)',body)
        if runnable and diagnostic:
            return act("Run the supplied test on the reported edition and compare its output with the expected result.",{"test":runnable[0].strip(),"observation":diagnostic[0].strip()})
        if has(r'feature request|^allow |^support ',title) and not has(r'for example|use case|for instance',body):
            return ask("use_case","Which concrete example requires this change and what result should it produce?")
        # A plugin traceback and its installed version identify the first isolation test.
        plugin = has(r'(?:site-packages|dist-packages)/([a-z][a-z0-9_]+)/[^\s:\n]+',body.replace("\\","/"))
        if plugin and has(r'AttributeError|TypeError|INTERNALERROR',body):
            name=plugin[1]
            if name not in ("_pytest","pluggy","pytest"):
                return ask("plugin_isolation",f"Does this same invocation still fail with {name} disabled in that environment?")
        # Capture runnable examples with their actual argument or signal, including fenced transcripts.
        command=has(r'^[ $>]*(?:python -m pytest|pytest|py\.test) [ \t]*(?![ \t]|v?\d+\.\d+|[-]{1,2}(?:version|help)\b)([^\s`][^\n`]{0,159})',body)
        signal=has(r'(?:AssertionError|ValueError|TypeError|AttributeError|ERROR|WARNING|FAILED)[^\n]{0,165}',body)
        if command and signal:
            return act(f"Replay {command[0].strip()} on the reported edition and compare its first diagnostic with the captured one.",{"command":command[0].strip(),"diagnostic":signal[0].strip()})
        if has(r'(?:tutorial|example|doc)',title) and has(r'pip install -e \.',body) and has(r'ValueError: [^\n]+',body):
            return act("Install the documented example in editable mode using the quoted project metadata and check the first packaging error.",{"diagnostic":has(r'ValueError: [^\n]+',body)[0]})
        if has(r'pytest',body) and has(r'```',body) and has(r'\[tool\.pytest\.ini_options\]|\[pytest\]',body) and has(r'(?:ini|config)file:\s*[^\n]+',body):
            return act("Run the reported project layout with the same config selected and compare collection against its declared paths.",{"header":has(r'(?:ini|config)file:\s*[^\n]+',body)[0]})
    if src.repo.endswith("/jest"):
        flag=has(r"--[a-zA-Z][a-zA-Z-]+",title)
        if flag and has(r"how|option|configure|documentation|support",title):
            opt=flag[0]
            evidence=src.find(["docs/CLI.md","website/versioned_docs/version-28.0/CLI.md"],r"^##+\s+.*"+re.escape(opt)+r"(?![a-zA-Z-])")
            if evidence:return act(f"Compare the requested behavior with the documented {opt} invocation on the named runner edition.",evidence)
        command=has(r"(?m)^[ $]*(?:(?:npx|yarn|pnpm) )?jest[ \t]+(?=--?\w|[^\s]+\.(?:test|spec)\.)[^\n`]{1,150}",body)
        diagnostic=has(r"(?:TypeError|ReferenceError|SyntaxError|Error):[^\n]{4,160}",body)
        if command and diagnostic:
            return act("Replay the given Jest invocation at the reported version and compare the first emitted diagnostic.",{"command":command[0].strip(),"diagnostic":diagnostic[0].strip()})
    return prior(report,src)
