from dispatch import accepts

def test_dispatch(dispatch_limit, pytestconfig, record_property):
    # The runner emits these independently in its native JUnit report.
    record_property("limit", pytestconfig.getini("dispatch_limit"))
    record_property("config", pytestconfig.inipath.name)
    assert accepts(6, dispatch_limit)

def test_neighbor(dispatch_limit):
    assert accepts(0, dispatch_limit)
