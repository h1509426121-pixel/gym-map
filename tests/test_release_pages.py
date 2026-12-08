import importlib.util,json,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location("pages",Path(__file__).resolve().parents[1]/"ops/pages_release.py")
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class PagesRelease(unittest.TestCase):
    def fixture(self,v):
        files={n:b"fixture" for n in p.FILES}
        files["index.html"]=('<meta name="easy-pro-version" content="'+v+'">').encode()
        files["sw.js"]=("const VERSION='"+v+"'").encode()
        files["version.json"]=json.dumps(dict(version=v,schema=1,channel="stable",sha256=p.sha256(files["index.html"]))).encode()
        return files
    def test_receipt_and_integrity(self):
        files=self.fixture("3.8.6")
        r=p.make_receipt(files,"a"*40,1);self.assertEqual(set(r["files"]),set(p.FILES))
        files["sw.js"]=b"bad"
        with self.assertRaises(ValueError):p.make_receipt(files,"a"*40,1)
    def test_no_stale_or_version_reuse(self):
        a=p.make_receipt(self.fixture("3.8.6"),"a"*40,1)
        p.validate_forward(a,a)
        b=p.make_receipt(self.fixture("3.8.7"),"b"*40,2)
        p.validate_forward(a,b)
        with self.assertRaises(ValueError):p.validate_forward(b,a)
        files=self.fixture("3.8.6");files["manifest.webmanifest"]=b"changed"
        with self.assertRaises(ValueError):p.validate_forward(a,p.make_receipt(files,"b"*40,2))
    def test_exact_main_success(self):
        s="a"*40;run=dict(head_sha=s,head_branch="main",path=p.WORKFLOW,event="push",status="completed",conclusion="success")
        jobs=[dict(name="regression",conclusion="success")]
        p.validate_run(run,jobs,s)
        for change in (dict(conclusion="failure"),dict(head_sha="b"*40),dict(event="pull_request"),dict(path="other"),dict(status="in_progress")):
            with self.assertRaises(ValueError):p.validate_run({**run,**change},jobs,s)
        with self.assertRaises(ValueError):p.validate_run(run,[dict(name="regression",conclusion="failure")],s)
if __name__=="__main__":unittest.main()
