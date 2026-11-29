"""Read project evidence first. Historical project code is read as text, never imported."""
import json
from pathlib import Path
import re
import subprocess

HERE=Path(__file__).resolve().parent

class Source:
    def __init__(self, checkout, repo, at):
        self.repo=repo
        self.checkout=checkout
        self.sha=self.git("rev-list","--first-parent","-1","--before="+at,"HEAD").strip()
        self.paths=set(self.git("ls-tree","-r","--name-only",self.sha).splitlines())
        self.cache={}
    def git(self,*args):
        return subprocess.check_output(["git","-C",str(self.checkout),*args],text=True)
    def find(self,files,pattern):
        for file in files:
            if file not in self.paths: continue
            if file not in self.cache: self.cache[file]=self.git("show",self.sha+":"+file).splitlines()
            for i,line in enumerate(self.cache[file],1):
                if re.search(pattern,line,re.I):
                    return {"source":f"https://github.com/{self.repo}/blob/{self.sha}/{file}#L{i}","line":line.strip()[:320]}
        return None

def read(report, src, roots=(), node="node"):
    title=report["title"]
    body=re.sub(r"<!--.*?-->","",report["body"],flags=re.S).replace("\r\n","\n")
    text=title+"\n"+body
    def ask(field,question):
        return {"action":"ask","field":field,"step":question}
    def act(step,evidence):
        return {"action":"advance","step":step,"evidence":evidence} if evidence else None
    def has(pattern, target=text):
        return bool(re.search(pattern,target,re.I))
    def check(files,pattern,step):
        return act(step,src.find(files,pattern))
    # A declaration or a reference checkout cannot answer what the reporter's loader saw.
    dep=re.search(r"""(?:cannot find (?:package|module)|could not resolve|failed to load module)\s+['"` ]*(@?[\w.-]+(?:/[\w.-]+)?)""",text,re.I)
    name=None
    if dep:
        name=dep[1]
        if not name.startswith("@"): name=name.split("/")[0]
        if not re.fullmatch(r"(?:@[a-z0-9][\w.-]*/)?[a-z0-9][\w.-]*",name,re.I): name=None
    if not name and has(r"(?:as a dependency|listed in|added to).{0,45}(?:package|dependenc)|as a dependency",title):
        name="prettier" if src.repo.endswith("prettier-vscode") else "mocha"
    if name:
        if roots:
            scan=json.loads(subprocess.check_output([node,str(HERE/"installed.mjs")],input=json.dumps({"roots":list(roots),"name":name}),text=True))
            if scan["status"]=="decided":
                step=(f"The inspected workspace resolves {name}. Inspect the failing caller and its exact import or subpath."
                      if scan["answer"] else f"The workspace cannot resolve {name} via CommonJS. Use the recorded install metadata to distinguish a missing dependency from an unavailable entry point.")
                return act(step,scan)
            return {**ask(scan["field"],"Which workspace handled this invocation?" if scan["field"]=="executing_workspace" else "Can the affected project directory be inspected?"),"evidence":scan}
        return ask("actual_install",f"Does the affected project's installed tree contain {name}? Please show the installed dependency in that workspace.")
    if src.repo.endswith("prettier-vscode"):
        docs=["README.md","package.json"]; provider=["src/PrettierEditProvider.ts","src/extension.ts"]
        if has(r"version is used|version precedence",title):
            e=src.find(["src/requirePrettier.ts","src/requirePkg.ts"],r"fileModule\.require|fallback to bundled")
            if e: return act("The resolver checks from the file's project and has a bundled fallback. Use that resolution order to explain which dependency to change.",e)
            e=src.find(["src/extension.ts"],r"(?:const|let|var) prettier = require\(['\"]prettier['\"]\)")
            pin=src.find(["package.json"],r'"prettier"\s*:\s*"[0-9]')
            if e and pin: return act("This edition imports Prettier from the extension module and pins its bundled version. Changing the project dependency does not change this import.",[e,pin])
        if has(r"option to ignore|ignore files",title):
            e=src.find(["src/PrettierEditProvider.ts"],r"format\(document\.|function format\(text: string, path: string")
            if e: return act("For the requested exclusion, check the document path before constructing formatting edits. Test one matching path and one file that should still format.",e)
        checks=[
          (r"version is used|version precedence|bundled.*project", ["src/requirePkg.ts","src/PrettierEditProvider.ts","package.json"],r"fallback to bundled|from ['\"]prettier['\"]|['\"]prettier['\"]\s*:", "Check which formatter this edition loads. The linked resolver or bundled dependency identifies its version policy."),
          (r"format document option|doesn.t (?:have|show).*format document", ["src/extension.ts"],r"registerDocumentFormattingEditProvider","Inspect the language selector passed to formatter registration and add the missing language ID if it is intended to be supported."),
          (r"can.t get this to work|format document command",docs,r"Format Document","Open the Command Palette and run Format Document on the active file."),
          (r"instructions.*setting|how.*(?:setting|configure)",["package.json"],r'"prettier\.[a-zA-Z]+"\s*:',"Use the extension's prettier-prefixed keys in VS Code settings, as declared in the extension manifest."),
          (r"bracket\s*spacing",docs,r"inside object literals|bracketSpacing","Check the bracketSpacing contract for object literals. Test arrays separately from objects."),
          (r"trailing comma",docs,r"controls the printing of trailing commas|prettier.trailingComma","Use the documented option and reproduce against the selected formatter edition, checking whether the project copy overrides the bundled copy."),
          (r"workspace.*(?:json|settings)|user/workspace",["src/extension.ts"],r"workspace\.workspaceFolders|selectorsCreator\(wf","Inspect workspace-scoped registration. Compare the file inside the open folder with the same file in user settings."),
          (r"eslint integration is broken|eslint integration.*regression",provider,r"prettierEslint\(|eslintIntegration.*doesParser","Exercise the ESLint integration branch on the supplied configuration and compare its output with running Prettier alone."),
          (r"ignore.*(?:by default|files)|option to ignore",docs+["src/ignoreFileHandler.ts","src/PrettierEditProvider.ts"],r"ignorePath|prettier-ignore|prettierignore|prettier\.format","Evaluate the requested exclusion against the extension's file-selection or formatting path. Use the linked ignore setting when supported."),
        ]
        for selector,files,needle,step in checks:
            if has(selector,title):
                answer=check(files,needle,step)
                if answer: return answer
        if has(r"(?:huge|large).*(?:save|format)|(?:save|format).*(?:huge|large)",title) and has(r'on.?save',text):
            e=src.find(docs,r"editor\.formatOnSave")
            if e: return act("Run Format Document explicitly on the same large file. If it finishes while save does not, check the editor's format-on-save time limit.",e)
        if has(r"unexpected output|different.*(?:cli|terminal)|worse than using the cli",title):
            return ask("actual_install","Which local formatter and version did the editor resolve, compared with the CLI?")
        if has(r"loop|hangs?|stuck",title):
            return ask("isolation","Does the same operation still fail with other extensions disabled?")
        if has(r"validation error|parse error",text):
            return ask("error","What exact diagnostic did the editor's developer console report?")
    else:
        # Use exact public switches or API names quoted by the report. Do not invent option semantics.
        docs=["bin/_mocha","lib/cli/run.js","lib/cli/run-option-metadata.js","docs/index.md","lib/mocha.js","README.md"]
        # Do not treat diagnostic boilerplate (e.g. "output of mocha --version") as the subject.
        subject=re.split(r"(?im)^#{1,6}\s*(?:versions?|environment|additional information)\s*$",body)[0]
        subject="\n".join(line for line in subject.splitlines() if not re.search(r"output of .*(?:version|--help)|\b(?:mocha|node|npm) --version",line,re.I))
        if has(r"example|document|readme|guide",title):
            for file in re.findall(r"https://github\.com/mochajs/mocha/blob/[^/\s]+/([\w./-]+)",subject):
                if file not in src.paths: continue
                anchor=re.search(re.escape(file)+r"#([\w-]+)",subject)
                term=re.escape(anchor[1].replace("-"," ")) if anchor else r"^#"
                e=src.find([file],term)
                if e: return act("Inspect the linked example at "+file+" against the behavior described in the opening and correct the example there.",e)
        if has(r"mocharc|config(?:uration)? file",title) and has(r"(?:not|doesn.t|fail|support|ignored)",text):
            return ask("configuration","Can you show the effective Mocha configuration or a minimal project using it? A declared flag does not show what the failing invocation consumed.")
        checks=[
          (r"watch",["bin/_mocha","lib/cli/run.js","lib/cli/run-option-metadata.js"],r"--watch-extensions|watch-files","Compare the watcher's default extensions with the file set requested in the report using this setting."),
          (r"before all other|order.*files|files.*order",docs,r"--file[ ,<]|['\"]file['\"]\s*:","Use Mocha's file-loading option to load the bootstrap test before the other files."),
          (r"convert to .*modules|migrate.*modules",["package.json"],r'"engines"|"main"',"Check the proposed module change against the declared package entry and supported runtimes before changing the distribution."),
          (r"disable globals",["lib/interfaces/bdd.js","lib/interfaces/tdd.js"],r"context\.(describe|suite)\s*=","Inspect where the selected interface assigns its suite functions to the global context; that is the point the proposed opt-out would change."),
          (r"diffs?|assertion errors",["lib/reporters/base.js"],r"err\.(showDiff|actual|expected)","Inspect the reporter's assertion-error fields and which differences the assertion library supplies; that determines where this display change belongs."),
        ]
        for selector,files,needle,step in checks:
            if has(selector,title):
                e=src.find(files,needle)
                if e:return act(step,e)
        opts=re.findall(r"(?<![\w-])--[a-z][a-z-]+",title) or re.findall(r"(?<![\w-])--[a-z][a-z-]+",subject)
        for opt in dict.fromkeys(opts):
            if opt in ("--version","--help") and opt not in title: continue
            if not has(r"how|support|allow|add|document|option|when|ignore|why|flag|possible",title): continue
            term=re.escape(opt[2:])
            e=src.find(docs, rf"""(?<![\w-])--{term}(?![\w-])|['"]{term}['"]\s*:""")
            if e: return act(f"Use the declared {opt} option as the first reproduction and compare it with the same invocation without that switch.",e)
        if has(r"how (?:do|can|to)|what (?:does|is)|support|feature request|allow|^add |should (?:be|have)",title):
            for term in re.findall(r"[a-z][a-zA-Z]{3,}", title):
                if term.lower() in {"mocha","what","when","that","this","with","allow","feature","request","should","could","have","support","does","from","tests","test","using","would","there","options","possible"}: continue
                e=src.find(docs,rf"(?:prototype\.{re.escape(term)}\b|--{re.escape(term)}\b|['\"]{re.escape(term)}['\"]\s*:)")
                if e: return act(f"Check the published {term} entry against the requested behavior and exercise that API directly.",e)
        if has(r"(?:should|could).*support|support (?:more|other)|feature request|^allow ",title) and not has(r"for example|use case|for instance|trying to",subject):
            return ask("use_case","Which concrete use case needs this change, and what can the current API not express?")
    # A concrete test supplied by the reporter can be run by the owner without another round trip.
    example=re.search(r"(?m)^\s*(?:describe|it|suite|test)(?:\.\w+)?\s*\(\s*['\"].{3,110}",body)
    if example and has(r"expected|actual|fails?|error|instead|should|output|passes",body):
        return act("Reproduce the supplied test and compare its observed result with the expected behavior.",{"opening":example[0].strip()[:120]})
    if has(r"hang|never (?:exit|finish)|timeout",title): return ask("reproduction","What is the smallest runnable test that reproduces the hang or timeout?")
    if has(r"command|cli|argument|flag|invok",title): return ask("invocation","What exact command and arguments produced this result?")
    if has(r"crash|error|fails? to (?:start|load)",title) and not has(r"\bat [\w./]|Error:",body):
        return ask("error","What exact error and stack did the failing invocation produce?")
    return ask("reproduction","Can you provide the smallest input and invocation that reproduce the reported result?")
