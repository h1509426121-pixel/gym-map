import importlib.util, json, tempfile, unittest
from pathlib import Path
from zipfile import ZipFile
spec=importlib.util.spec_from_file_location("release_checks",Path(__file__).resolve().parents[1]/"ops/release_checks.py")
r=importlib.util.module_from_spec(spec); spec.loader.exec_module(r)
class ReleaseChecks(unittest.TestCase):
    def test_version(self):
        self.assertEqual(r.version_code("3.1.2"),30102)
        for v in ("3.1","03.1.2","3.100.1","3.1.2-alpha"):
            with self.assertRaises(ValueError): r.version_code(v)
    def test_web_exact_hash(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); page=b'<meta name="easy-pro-version" content="3.2.3">'
            (p/"index.html").write_bytes(page);(p/"sw.js").write_text("const VERSION='3.2.3'")
            r.write(p/"version.json",dict(version="3.2.3",channel="stable",schema=1,sha256=r.digest(page)))
            self.assertEqual(r.web(p)["version"],"3.2.3")
            (p/"index.html").write_bytes(page+b"!")
            with self.assertRaises(ValueError):r.web(p)
    def test_web_compare_requires_version_bump_for_worker_or_asset(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); a=root/'a'; b=root/'b'; a.mkdir(); b.mkdir()
            def fixture(p,v):
                page=('<meta name="easy-pro-version" content="'+v+'">').encode()
                (p/'index.html').write_bytes(page)
                (p/'sw.js').write_text("const VERSION='"+v+"'")
                r.write(p/'version.json',dict(version=v,channel='stable',schema=1,sha256=r.digest(page)))
                for name in r.WEB_FILES[3:]: (p/name).write_text('same')
            fixture(a,'3.3.3'); fixture(b,'3.3.3'); r.web_compare(a,b)
            (a/'sw.js').write_text("const VERSION='3.3.3'; // changed")
            with self.assertRaises(ValueError): r.web_compare(a,b)
            fixture(a,'3.3.3'); (a/'gym-icon-192.svg').write_text('changed')
            with self.assertRaises(ValueError): r.web_compare(a,b)
            fixture(a,'3.3.4'); r.web_compare(a,b)
            with self.assertRaises(ValueError): r.web_compare(b,a)
    def test_signed_payload(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); u=p/"unsigned.apk"; s=p/"signed.apk"; m=p/"meta.json"; c=p/"cert.txt"
            r.write(m,{})
            for f in (u,s):
                with ZipFile(f,"w") as z:z.writestr("assets/www/bootstrap/index.html",b"web")
            c.write_text("Signer #1 certificate SHA-256 digest: "+r.CERT)
            r.signed(m,u,s,c,p/"release.json")
            c.write_text("Signer #1 certificate SHA-256 digest: "+"0"*64)
            with self.assertRaises(ValueError):r.signed(m,u,s,c,p/"release.json")
            c.write_text("Signer #1 certificate SHA-256 digest: "+r.CERT)
            with ZipFile(s,"w") as z:z.writestr("assets/www/bootstrap/index.html",b"wrong")
            with self.assertRaises(ValueError):r.signed(m,u,s,c,p/"release.json")
    def test_release_no_version_reuse(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); apk=p/"Easy-Pro-v3.1.2-release.apk"; apk.write_bytes(b"apk")
            m=p/"release.json"; tags=p/"tags"; sha="a"*40
            r.write(m,dict(package=r.PACKAGE,androidVersion="3.1.2",versionCode=30102,nativeSource=sha,certificateSha256=r.CERT,apkFile=apk.name,apkSha256=r.digest(apk.read_bytes())))
            tags.write_text("android-v3.1.1\n");r.publish(m,apk,"3.1.2","30102",sha,tags)
            tags.write_text("android-v3.1.2\n")
            with self.assertRaises(ValueError):r.publish(m,apk,"3.1.2","30102",sha,tags)
            tags.write_text("");apk.write_bytes(b"tampered")
            with self.assertRaises(ValueError):r.publish(m,apk,"3.1.2","30102",sha,tags)
    def test_environments_require_single_review_and_main(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d); s=p/"sign.json"; rls=p/"release.json"; rules=p/"rules.json"
            policy=dict(custom_branch_policies=True,protected_branches=False)
            r.write(s,dict(deployment_branch_policy=policy,protection_rules=[]))
            review=dict(type="required_reviewers",reviewers=[{"type":"User"}],prevent_self_review=False)
            r.write(rls,dict(deployment_branch_policy=policy,protection_rules=[review]))
            r.write(rules,[dict(branch_policies=[dict(name="main",type="branch")])])
            r.environments(s,rls,rules,rules)
            r.write(rls,dict(deployment_branch_policy=policy,protection_rules=[]))
            with self.assertRaises(ValueError):r.environments(s,rls,rules,rules)
            r.write(rls,dict(deployment_branch_policy=policy,protection_rules=[review]))
            r.write(rules,[dict(branch_policies=[dict(name="*",type="branch")])])
            with self.assertRaises(ValueError):r.environments(s,rls,rules,rules)
if __name__=="__main__":unittest.main()
