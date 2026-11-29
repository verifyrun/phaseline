"""Capture what the actual test consumed. In this project the policy reads the value once."""
import json
import os
from pathlib import Path
import pytest

def pytest_addoption(parser):
    parser.addini("dispatch_limit","Maximum queued parcels",default="6")

@pytest.fixture
def dispatch_limit(request):
    value = int(request.config.getini("dispatch_limit"))
    request.node.observed_values = {"dispatch_limit":value}
    return value

@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item,call):
    report = (yield).get_result()
    if report.when != "call":
        return
    with Path(os.environ["CAPTURE"]).open("a") as f:
        selected=item.config.inipath
        json.dump(dict(run=os.environ["ATTEMPT"],release=os.environ["EDITION"],subject=item.nodeid,
                       config=selected.name if selected else None,values=item.observed_values,
                       outcome=report.outcome),f)
        f.write("\n")
