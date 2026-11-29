"""Study adapter for natural-language openings. Never execute reported commands."""
import json
import re
import subprocess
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
        return effective(", ".join(opt) if opt else "options")
    if has(r'add .*separator|change.*(?:style|format)',title) and not has(r'(?:desired|expected) output\s*:\s*`',body):
        return ask("expected_output","Can you show the exact desired output for the example so we can check the formatter against it?")
    if has(r'(?:regression|broken|throws)',title) and has(r'(?:\d+\.){2}\d+',body):
        commands = re.findall(r'(?m)^\s*((?:\./[\w/.-]+|npx mocha|pytest|python -m pytest)\s+[^\n`]{2,180})',body)
        if commands and has(r'works in|worked|expected behavior|scenario|on code change',body):
            return act("Replay the reported invocation on the named failing edition and compare the observed failure with the supplied working or expected behavior.",{"invocations":commands[:2]})
    source_checks = [
        (r'browser.*(?:suite|test).*CI',["Makefile","package.json"],r'test-browser|test/browser|browser-test',"Wire this browser suite into CI and require its exit status on the release job."),
        (r'(?:modules|ESM).*older',["lib/utils.js","lib/esm-utils.js"],r'12\.11|has.*esm|supports.*esm|import\(',"Exercise the reported older runtime with its module flag against the version guard and a runtime without module support."),
        (r'stack trace.*(?:right away|immediate)',["lib/reporters/base.js","lib/reporters/spec.js"],r'EVENT_TEST_FAIL|on\(.fail',"Register a reporter for the test-failure event and emit the error stack there, before the end-of-run summary."),
        (r'command.line arguments|process\.argv',["bin/_mocha","lib/cli/options.js","lib/cli/cli.js"],r'process\.argv|yargs',"Use a fixture that records process.argv before application startup. Separate runner flags from the arguments intended for the application and exercise both."),
    ]
    for pattern, paths, needle, step in source_checks:
        if has(pattern,title):
            evidence=src.find(paths,needle)
            if evidence:return act(step,evidence)
    if src.repo.endswith("/pytest"):
        if has(r'not (?:read|load|recogniz)|ignor|not picked up|no effect',title) and has(r'pytest.ini|pyproject.toml|tox.ini|addopts',body):
            return effective("reported option")
        runnable=has(r'^\s*(?:async )?def test_\w+\(',body)
        diagnostic=has(r'AssertionError|TypeError|ValueError|FAILED |ERROR |expected.*(?:result|output)|should (?:pass|fail)',body)
        if runnable and diagnostic:
            return act("Run the supplied test on the reported edition and compare its output with the expected result.",{"test":runnable[0].strip(),"observation":diagnostic[0].strip()})
        if has(r'feature request|^allow |^support ',title) and not has(r'for example|use case|for instance',body):
            return ask("use_case","Which concrete example requires this change and what result should it produce?")
    return prior(report,src)
