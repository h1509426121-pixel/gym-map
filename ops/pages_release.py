"""Single branch-source Pages promotion. No secrets, no force push, no rebuild.
Use gh with an existing authenticated owner/app identity that can trigger Pages.
A successful main regression is mandatory. An upload is never a public release.
"""
import argparse, base64, hashlib, json, os, re, subprocess, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = "h1509426121-pixel/gym-map"
SITE = "https://h1509426121-pixel.github.io/gym-map/"
FILES = ("gym-icon-192.svg", "gym-icon-512.svg", "index.html", "manifest.webmanifest", "sw.js", "version.json")
WORKFLOW = ".github/workflows/easy-pro-check.yml"
VERIFY = ".github/workflows/verify-public-pages.yml"
TEMPLATE = "ops/verify-public-pages.yml"
RECEIPT = "release-source.json"

def require(ok, message):
    if not ok:
        raise ValueError(message)

def sha256(data):
    return hashlib.sha256(data).hexdigest()

def version(v):
    require(isinstance(v,str) and re.fullmatch(r"[1-9]\d*\.(0|[1-9]\d?)\.(0|[1-9]\d?)", v), "invalid version")
    return tuple(map(int,v.split(".")))

def canonical(obj):
    return json.dumps(obj, sort_keys=True, indent=2)+"\n"

def make_receipt(files, source, run_id):
    require(set(files)==set(FILES),"unexpected release files")
    require(re.fullmatch(r"[0-9a-f]{40}",source),"invalid source commit")
    require(str(run_id).isdigit() and int(run_id)>0,"invalid workflow run")
    m=json.loads(files["version.json"])
    v=m["version"]; version(v)
    require(m["schema"]==1 and m["channel"]=="stable","incompatible manifest")
    require(m["sha256"]==sha256(files["index.html"]),"HTML hash mismatch")
    require(('name="easy-pro-version" content="'+v+'"').encode() in files["index.html"],"HTML version mismatch")
    require(("const VERSION='"+v+"'").encode() in files["sw.js"],"service worker version mismatch")
    return dict(source=source,run_id=int(run_id),version=v,files={name:sha256(files[name]) for name in FILES})

def validate_run(run,jobs,source,after_regression=False):
    require(run.get("head_sha")==source and run.get("head_branch")=="main","run does not match current main")
    require(run.get("path")==WORKFLOW and run.get("event") in ("push","workflow_dispatch"),"wrong workflow")
    require(any(j.get("name")=="regression" and j.get("status","completed")=="completed" and j.get("conclusion")=="success" for j in jobs),"regression job did not pass")
    if after_regression:
        require(os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("GITHUB_REF")=="refs/heads/main" and os.environ.get("GITHUB_SHA")==source and os.environ.get("GITHUB_RUN_ID")==str(run.get("id")),"not the current main workflow")
        require(run.get("status")=="in_progress" and run.get("run_attempt")==int(os.environ.get("GITHUB_RUN_ATTEMPT","0")),"wrong workflow attempt")
        require(all(j.get("conclusion")=="success" or j.get("name")=="Authorized Pages promotion" for j in jobs),"unexpected unsuccessful jobs")
    else:
        require(run.get("status")=="completed" and run.get("conclusion")=="success","main regression not successful")
        # Missing authorization is an explicit skipped publication, not a green
        # deployment. A verified build may still be promoted by an authorized operator.
        require(all(j.get("conclusion")=="success" or
                    (j.get("name")=="Authorized Pages promotion" and j.get("conclusion")=="skipped")
                    for j in jobs),"unexpected unsuccessful jobs")

def validate_forward(previous,candidate):
    a,b=version(previous["version"]),version(candidate["version"])
    require(b>=a,"refusing older version")
    require(b>a or candidate["files"]==previous["files"],"changed files require a version bump")

def api(path,method="GET",body=None):
    cmd=["gh","api","--method",method,"repos/"+REPO+"/"+path]
    if body is not None: cmd+=["--input","-"]
    try:
        result=subprocess.run(cmd,input=None if body is None else json.dumps(body),text=True,capture_output=True,check=True,timeout=45)
    except subprocess.TimeoutExpired:
        raise ValueError(f"GitHub API {method} timed out; inspect actual branch head before retrying any write") from None
    except subprocess.CalledProcessError as exc:
        # Print only a recognized HTTP status and fixed guidance, never stderr,
        # response bodies, headers, environment values or credentials.
        match=re.search(r"\bHTTP ([1-5][0-9]{2})\b",exc.stderr or "")
        status=match.group(1) if match else None
        guidance={
            "401":"invalid or expired token; verify the stored token",
            "403":"permission, policy or rate-limit restriction; verify repository access and token permissions",
            "404":"resource unavailable to this identity; verify repository selection and permissions",
            "422":"request rejected; inspect current branch or workflow state",
            "429":"rate limit; do not repeatedly retry",
        }.get(status,"check GitHub API availability and token configuration")
        raise ValueError(f"GitHub API {method} failed (HTTP {status or 'unknown'}): {guidance}") from None
    return json.loads(result.stdout) if result.stdout.strip() else None

def head(branch):
    return api("git/ref/heads/"+branch)["object"]["sha"]

def tree_at(sha):
    commit=api("git/commits/"+sha)
    root=commit["tree"]["sha"]
    tree=api("git/trees/"+root+"?recursive=1")
    require(not tree.get("truncated"),"tree truncated")
    return root,{x["path"]:x for x in tree["tree"]}

def blob(entry):
    r=api("git/blobs/"+entry["sha"])
    require(r.get("encoding")=="base64","unsupported blob")
    b=base64.b64decode(r["content"])
    require(hashlib.sha1(("blob "+str(len(b))+"\0").encode()+b).hexdigest()==entry["sha"],"Git blob integrity mismatch")
    return b

def payload(tree,prefix=""):
    return {name:blob(tree[prefix+name]) for name in FILES}

def public_matches(files):
    # Independently compare every exact byte stream; network failures remain fail-closed.
    def match(name):
        try:
            with urllib.request.urlopen(SITE+name+"?epverify="+str(time.time_ns()),timeout=10) as r:
                return r.read()==files[name]
        except Exception:return False
    with ThreadPoolExecutor(max_workers=len(FILES)) as pool:
        return all(list(pool.map(match,FILES)))

def regression_passed(jobs):
    return any(j.get("name")=="regression" and j.get("status","completed")=="completed" and j.get("conclusion")=="success" for j in jobs)

def poll_regression_jobs(fetch,after_regression,attempts=20,delay=3.0):
    """GitHub's jobs API can lag a just-completed regression job by tens of
    seconds. The in-run promotion starts immediately after regression, so poll
    briefly before the gate declares the release blocked. Manual mode checks
    once. Always fail-closed: validate_run rejects a still-missing success."""
    jobs=fetch()
    if not after_regression or regression_passed(jobs):
        return jobs
    for _ in range(attempts-1):
        time.sleep(delay)
        jobs=fetch()
        if regression_passed(jobs):
            return jobs
    return jobs

def promote(run_id,do_write=False,after_regression=False):
    main,old=head("main"),head("gh-pages")
    run=api("actions/runs/"+str(run_id))
    jobs=poll_regression_jobs(lambda: api("actions/runs/"+str(run_id)+"/jobs?per_page=100")["jobs"],after_regression)
    validate_run(run,jobs,main,after_regression)
    _,source=tree_at(main);root,target=tree_at(old)
    require({p[5:] for p,x in source.items() if p.startswith("dist/") and x["type"]=="blob"}==set(FILES),"dist file list changed")
    current,candidate=payload(target),payload(source,"dist/")
    previous=make_receipt(current,old,1)
    receipt=make_receipt(candidate,main,run_id)
    validate_forward(previous,receipt)
    require(public_matches(current),"previous release not yet verified online; resolve that release first")
    identical=current==candidate
    same_verifier=target.get(VERIFY,{}).get("sha")==source[TEMPLATE]["sha"]
    if identical and same_verifier:
        print("ALREADY_PUBLIC",receipt["version"],old)
        return
    print(canonical(receipt))
    if not do_write:
        print("DRY_RUN: no branch changes");return
    entries=[dict(path=name,mode=source["dist/"+name]["mode"],type="blob",sha=source["dist/"+name]["sha"]) for name in FILES]
    entries += [dict(path=VERIFY,mode="100644",type="blob",sha=source[TEMPLATE]["sha"]),
                dict(path=RECEIPT,mode="100644",type="blob",content=canonical(receipt))]
    require(".nojekyll" in target,"missing .nojekyll; inspect Pages branch")
    new_tree=api("git/trees","POST",dict(base_tree=root,tree=entries))["sha"]
    actual=api("git/trees/"+new_tree+"?recursive=1")
    require(not actual.get("truncated"),"promotion tree truncated")
    index={x["path"]:x["sha"] for x in actual["tree"]}
    require(all(index.get(n)==source["dist/"+n]["sha"] for n in FILES),"promotion payload mismatch")
    require(index.get(VERIFY)==source[TEMPLATE]["sha"],"verifier mismatch")
    new=api("git/commits","POST",dict(message="Publish tested Easy Pro "+receipt["version"]+" from "+main,tree=new_tree,parents=[old]))["sha"]
    require(head("main")==main and head("gh-pages")==old,"branch moved, restart")
    # Non-force update; any competing divergent gh-pages commit fails.
    api("git/refs/heads/gh-pages","PATCH",dict(sha=new,force=False))
    require(head("gh-pages")==new,"publication branch moved; inspect actual head")
    print("PUSHED_NOT_YET_PUBLIC",new)
    print("Verify branch Pages build and public verification workflow before reporting success.")
    if after_regression:
        for _ in range(12):
            require(head("gh-pages")==new,"publication branch moved during verification")
            if public_matches(candidate):
                print("PUBLIC_BYTES_VERIFIED",receipt["version"],new)
                return
            time.sleep(15)
        raise ValueError("Branch pushed but public bytes not verified; inspect Pages, do not repush")

def main():
    p=argparse.ArgumentParser()
    commands=p.add_subparsers(dest="command",required=True)
    r=commands.add_parser("receipt");r.add_argument("dist");r.add_argument("source");r.add_argument("run_id",type=int);r.add_argument("output")
    a=commands.add_parser("promote");a.add_argument("run_id",type=int);a.add_argument("--publish",action="store_true");a.add_argument("--after-regression",action="store_true")
    x=p.parse_args()
    if x.command=="receipt":
        root=Path(x.dist); require({p.name for p in root.iterdir() if p.is_file()}==set(FILES),"unexpected dist files")
        receipt=make_receipt({n:(root/n).read_bytes() for n in FILES},x.source,x.run_id)
        Path(x.output).write_text(canonical(receipt))
    else:promote(x.run_id,x.publish,x.after_regression)
if __name__=="__main__":
    try:main()
    except (ValueError,KeyError,subprocess.CalledProcessError) as e:
        print("Release blocked:",str(e),file=sys.stderr);sys.exit(1)
