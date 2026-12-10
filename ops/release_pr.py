"""One authorized PR-to-public release command, using the existing Pages path.

Run from a trusted operator/agent with authenticated gh. No credential creation,
no PR workflow secrets, no force push, no second publication mechanism.
"""
import argparse, json, os, re, subprocess, sys, tempfile, time
from pathlib import Path
from pages_release import REPO, FILES, WORKFLOW, VERIFY, TEMPLATE, api, head, tree_at, payload, blob, public_matches, make_receipt, require
from pr_regression_proof import valid_receipt
from release_mutex import ReleaseMutex

CHECK = "easy-pro-check.yml"
SHA = re.compile(r"[0-9a-f]{40}")

class Release:
    def __init__(self, pr, expected_head, expected_base, seconds=900):
        require(pr>0 and SHA.fullmatch(expected_head) and SHA.fullmatch(expected_base), "pin the authorized PR head and main base")
        self.number,self.candidate,self.base=pr,expected_head,expected_base
        self.deadline=time.monotonic()+seconds
        self.last=None

    def report(self, message):
        if message!=self.last:
            print(message,flush=True)
            self.last=message

    def until(self, label, check):
        while time.monotonic()<self.deadline:
            result=check()
            if result is not None:
                return result
            self.report(label)
            time.sleep(min(5,max(0,self.deadline-time.monotonic())))
        raise ValueError("release still pending: "+label+"; resume the same pinned command, do not create a new version")

    def pr(self):
        p=api(f"pulls/{self.number}")
        require((p.get("head",{}).get("repo") or {}).get("full_name")==REPO and
                (p.get("base",{}).get("repo") or {}).get("full_name")==REPO and
                p["base"]["ref"]=="main" and p["head"]["sha"]==self.candidate,
                "PR head, repository or target changed; review before proceeding")
        if p.get("merged"):
            require(SHA.fullmatch(p.get("merge_commit_sha") or "") and head("main")==p["merge_commit_sha"],
                    "main moved after merge; inspect current release")
        else:
            require(p["state"]=="open" and p["base"]["sha"]==self.base and head("main")==self.base,
                    "PR closed or main base changed; do not merge stale candidate")
        return p

    def workflow(self, sha, event):
        runs=api(f"actions/workflows/{CHECK}/runs?event={event}&head_sha={sha}&per_page=30")["workflow_runs"]
        exact=[r for r in runs if r.get("head_sha")==sha and r.get("event")==event and r.get("path")==WORKFLOW]
        if not exact:return None
        run=max(exact,key=lambda r:(r["id"],r.get("run_attempt",1)))
        if run.get("status")!="completed":return None
        require(run.get("conclusion")=="success",f"regression failed: Actions run {run['id']}; read its failing step, correct the cause, then resume")
        return run

    def verified_pr(self, p, run):
        require(run.get("head_sha")==self.candidate and run.get("conclusion")=="success","wrong PR run")
        merge=p.get("merge_commit_sha") or ""
        require(SHA.fullmatch(merge),"GitHub has not prepared the merge tree")
        tree=api("git/commits/"+merge)["tree"]["sha"]
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(["gh","run","download",str(run["id"]),"--repo",REPO,
                            "--name",f"pr-regression-tree-{run['run_attempt']}","--dir",tmp],
                           check=True,timeout=45,stdout=subprocess.DEVNULL)
            receipt=json.loads((Path(tmp)/"pr-tree.json").read_text())
        require(valid_receipt(receipt,tree,p,run,REPO),"exact PR merge-tree proof missing or mismatched")
        return tree

    def public_release(self, source, source_run=None):
        pages=head("gh-pages")
        _,target=tree_at(pages)
        _,src=tree_at(source)
        if any(target.get(n,{}).get("sha")!=src.get("dist/"+n,{}).get("sha") for n in FILES):
            return None
        if target.get(VERIFY,{}).get("sha")!=src.get(TEMPLATE,{}).get("sha"):
            return None
        files=payload(target)
        receipt=json.loads(blob(target["release-source.json"]))
        expected=make_receipt(files,receipt["source"],receipt["run_id"])
        require(receipt==expected,"publication receipt does not match all six branch files")
        # Source-only releases legitimately reuse the last verified identical payload.
        # A new web payload must have the exact main run recorded by the promotion job.
        if source_run is not None and receipt["source"]==source:
            require(receipt["run_id"]==source_run["id"],"release receipt belongs to a different main run")
        runs=api(f"actions/runs?branch=gh-pages&head_sha={pages}&per_page=50")["workflow_runs"]
        for name in ("pages build and deployment","Verify public Easy Pro release"):
            matching=[r for r in runs if r.get("head_sha")==pages and r.get("name")==name]
            if not matching:return None
            latest=max(matching,key=lambda r:(r["id"],r.get("run_attempt",1)))
            if latest.get("status")!="completed":return None
            require(latest.get("conclusion")=="success",f"{name} failed: Actions run {latest['id']}; inspect the actual release, do not repush")
        if not public_matches(files):return None
        require(head("gh-pages")==pages and head("main")==source,"branch moved during public verification")
        return dict(version=receipt["version"],pages=pages,source=source,receipt=receipt)

    def execute(self):
        self.mutex=ReleaseMutex(self.number,self.candidate,self.base)
        claim=self.mutex.acquire()
        self.report("RELEASE_MUTEX_HELD "+claim)
        try:
            return self.execute_locked()
        finally:
            if self.mutex.ambiguous:
                self.report("RELEASE_MUTEX_RETAINED "+claim+"; reconcile the merge outcome before recovery")
            else:
                self.mutex.release()

    def execute_locked(self):
        self.mutex.assert_owned()
        p=self.pr()
        run=self.until("PR regression pending",lambda:self.workflow(self.candidate,"pull_request"))
        p=self.pr()
        if not p.get("merged"):
            require(p.get("mergeable") is True and p.get("mergeable_state")=="clean","PR is not clean and mergeable; inspect all checks")
            tested_tree=self.verified_pr(p,run)
            # Do not overlap a previous release. CI-only changes may keep the same public bytes.
            self.until("previous main regression pending",lambda:self.workflow(self.base,"push"))
            self.until("previous public release pending",lambda:self.public_release(self.base))
            p=self.pr()
            require(p.get("mergeable") is True and p.get("mergeable_state")=="clean" and
                    api("git/commits/"+p["merge_commit_sha"])["tree"]["sha"]==tested_tree,
                    "candidate merge tree changed")
            self.mutex.assert_owned()
            p=self.pr()
            require(p.get("mergeable") is True and p.get("mergeable_state")=="clean" and
                    api("git/commits/"+p["merge_commit_sha"])["tree"]["sha"]==tested_tree,
                    "candidate merge tree changed after mutex check")
            self.report("Exact PR checks passed; merging pinned head")
            self.mutex.ambiguous=True
            result=api(f"pulls/{self.number}/merge","PUT",{"sha":self.candidate,"merge_method":"merge"})
            require(result.get("merged") is True,"merge not confirmed; inspect PR, never blindly repeat")
            p=self.pr()
            require(p.get("merged") is True and p["merge_commit_sha"]==result.get("sha"),"merge result changed; inspect refs")
            require(api("git/commits/"+p["merge_commit_sha"])["tree"]["sha"]==tested_tree,"merged tree differs; stop, main must run full regression")
            self.mutex.ambiguous=False
        else:
            self.verified_pr(p,run)
        merged=p["merge_commit_sha"]
        main_run=self.until("main validation/promotion pending",lambda:self.workflow(merged,"push"))
        jobs=api(f"actions/runs/{main_run['id']}/jobs?per_page=100")["jobs"]
        require(any(j.get("name")=="regression" and j.get("conclusion")=="success" for j in jobs),"main regression not verified")
        _,src=tree_at(merged)
        _,old=tree_at(self.base)
        changed=any(src.get("dist/"+n,{}).get("sha")!=old.get("dist/"+n,{}).get("sha") for n in FILES) or src.get(TEMPLATE,{}).get("sha")!=old.get(TEMPLATE,{}).get("sha")
        if changed:
            require(any(j.get("name")=="Authorized Pages promotion" and j.get("conclusion")=="success" for j in jobs),
                    "automatic publication not verified; inspect authorization or use the existing authorized promotion command")
        result=self.until("public deployment verification pending",lambda:self.public_release(merged,main_run))
        if changed:
            require(result["receipt"]["source"]==merged and result["receipt"]["run_id"]==main_run["id"],
                    "new payload lacks the exact source/run receipt")
        self.mutex.assert_owned()
        self.report("PUBLIC_VERIFIED "+result["version"]+" "+result["pages"])
        return result

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pr",type=int)
    parser.add_argument("--head",required=True,help="explicitly authorized full PR head SHA")
    parser.add_argument("--base",required=True,help="full main SHA against which the PR was prepared")
    parser.add_argument("--timeout",type=int,default=900,help="bounded polling budget in seconds")
    parser.add_argument("--publish",action="store_true",help="authorize merge of only this pinned PR")
    args=parser.parse_args()
    try:
        require(30<=args.timeout<=1800,"timeout must be between 30 and 1800 seconds")
        release=Release(args.pr,args.head,args.base,args.timeout)
        if args.publish:
            release.execute()
        else:
            p=release.pr()
            print(json.dumps({"pr":args.pr,"head":args.head,"base":args.base,"merged":p.get("merged",False),"mode":"inspect only"}))
    except (ValueError,KeyError,OSError,subprocess.SubprocessError) as exc:
        # Existing API helper sanitizes transport errors. Do not dump API bodies or credentials.
        print("RELEASE_STOPPED: "+(str(exc) if isinstance(exc,ValueError) else type(exc).__name__),file=sys.stderr)
        return 1
    return 0

if __name__=="__main__":
    sys.exit(main())
