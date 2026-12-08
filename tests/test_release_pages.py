import importlib.util,json,unittest
from unittest.mock import patch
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
    def test_api_failure_reports_status_without_credentials(self):
        for status,expected in (("401","invalid or expired"),("403","permission"),("404","resource unavailable")):
            error=p.subprocess.CalledProcessError(1,["gh"],stderr="gh: sensitive response marker (HTTP "+status+")")
            with patch.object(p.subprocess,"run",side_effect=error):
                with self.assertRaises(ValueError) as ctx:p.api("git/ref/heads/main")
                self.assertIn(expected,str(ctx.exception))
                self.assertIn("HTTP "+status,str(ctx.exception))
                self.assertNotIn("sensitive response marker",str(ctx.exception))
        error=p.subprocess.CalledProcessError(1,["gh"],stderr="sensitive response marker")
        with patch.object(p.subprocess,"run",side_effect=error):
            with self.assertRaisesRegex(ValueError,"HTTP unknown"):p.api("git/ref/heads/main")
    def test_api_timeout_is_fail_closed(self):
        error=p.subprocess.TimeoutExpired(["gh"],45,stderr="private marker")
        with patch.object(p.subprocess,"run",side_effect=error):
            with self.assertRaisesRegex(ValueError,"inspect actual branch head") as ctx:p.api("git/refs/heads/gh-pages","PATCH")
            self.assertNotIn("private marker",str(ctx.exception))
    def test_parallel_public_matches_still_compares_all_bytes(self):
        import io
        from urllib.parse import urlsplit
        files=self.fixture("3.8.29")
        seen=[]
        def fetch(url,timeout):
            name=urlsplit(url).path.rsplit("/",1)[-1]
            seen.append(name)
            return io.BytesIO(files[name])
        with patch.object(p.urllib.request,"urlopen",side_effect=fetch):
            self.assertTrue(p.public_matches(files))
            self.assertCountEqual(seen,p.FILES)
        def bad(url,timeout):
            name=urlsplit(url).path.rsplit("/",1)[-1]
            if name=="sw.js":return io.BytesIO(b"stale")
            return io.BytesIO(files[name])
        with patch.object(p.urllib.request,"urlopen",side_effect=bad):
            self.assertFalse(p.public_matches(files))
        with patch.object(p.urllib.request,"urlopen",side_effect=TimeoutError):
            self.assertFalse(p.public_matches(files))
    def test_missing_authorization_allows_only_verified_manual_fallback(self):
        s="a"*40
        run=dict(head_sha=s,head_branch="main",path=p.WORKFLOW,event="push",status="completed",conclusion="success")
        jobs=[dict(name="regression",conclusion="success"),dict(name="Pages authorization preflight",conclusion="success"),dict(name="Authorized Pages promotion",conclusion="skipped")]
        p.validate_run(run,jobs,s)
        with self.assertRaises(ValueError):
            p.validate_run(run,[{**jobs[0],"conclusion":"skipped"},*jobs[1:]],s)
        with self.assertRaises(ValueError):
            p.validate_run(run,[*jobs[:2],{**jobs[2],"conclusion":"failure"}],s)
        with self.assertRaises(ValueError):
            p.validate_run(run,[*jobs,dict(name="other check",conclusion="skipped")],s)
    def test_in_run_promotion_requires_exact_workflow_attempt(self):
        s="a"*40
        run=dict(id=42,run_attempt=2,head_sha=s,head_branch="main",path=p.WORKFLOW,event="push",status="in_progress")
        jobs=[dict(name="regression",status="completed",conclusion="success"),dict(name="Authorized Pages promotion",status="in_progress",conclusion=None)]
        env=dict(GITHUB_ACTIONS="true",GITHUB_REF="refs/heads/main",GITHUB_SHA=s,GITHUB_RUN_ID="42",GITHUB_RUN_ATTEMPT="2")
        with patch.dict(p.os.environ,env,clear=True):
            p.validate_run(run,jobs,s,True)
            with self.assertRaises(ValueError):p.validate_run({**run,"run_attempt":1},jobs,s,True)
            with self.assertRaises(ValueError):p.validate_run(run,[{**jobs[0],"conclusion":"failure"},jobs[1]],s,True)
        with self.assertRaises(ValueError):p.validate_run(run,jobs,s,True)
if __name__=="__main__":unittest.main()
