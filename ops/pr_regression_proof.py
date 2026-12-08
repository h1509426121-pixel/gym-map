"""Reuse regression only for the exact previously tested PR merge tree."""
import json, os, re, subprocess, tempfile
from pathlib import Path

WORKFLOW = "easy-pro-check.yml"
def valid_receipt(receipt, tree, pr, run, repository):
    return (
        isinstance(receipt, dict) and
        re.fullmatch(r"[0-9a-f]{40}", tree) is not None and
        receipt == {"tree": tree, "pr": pr["number"], "head": pr["head"]["sha"],
                    "run": run["id"], "attempt": run["run_attempt"], "repository": repository}
        and pr["head"]["repo"]["full_name"] == repository
        and pr["base"]["ref"] == "main"
        and run["event"] == "pull_request" and run["status"] == "completed"
        and run["conclusion"] == "success"
        and run["head_sha"] == pr["head"]["sha"]
        and run["path"] == ".github/workflows/" + WORKFLOW
    )

def gh(*args):
    return subprocess.check_output(["gh", *args], text=True, timeout=45)

def find_proof(repository, sha, tree):
    prs=json.loads(gh("api", f"repos/{repository}/commits/{sha}/pulls"))
    for pr in prs:
        if not pr.get("merged_at") or pr.get("merge_commit_sha") != sha or pr["base"]["ref"] != "main":
            continue
        if (pr["head"].get("repo") or {}).get("full_name") != repository:
            continue
        endpoint=f"repos/{repository}/actions/workflows/{WORKFLOW}/runs?event=pull_request&head_sha={pr['head']['sha']}&status=success&per_page=30"
        for run in json.loads(gh("api", endpoint))["workflow_runs"]:
            if run.get("head_sha") != pr["head"]["sha"] or run.get("conclusion") != "success":
                continue
            with tempfile.TemporaryDirectory() as tmp:
                try:
                    gh("run","download",str(run["id"]),"--repo",repository,"--name",
                       f"pr-regression-tree-{run['run_attempt']}","--dir",tmp)
                    receipt=json.loads((Path(tmp)/"pr-tree.json").read_text())
                    if valid_receipt(receipt,tree,pr,run,repository):
                        return True
                except (OSError, ValueError, KeyError, subprocess.SubprocessError):
                    continue
    return False

if __name__ == "__main__":
    try:
        tree=subprocess.check_output(["git","rev-parse","HEAD^{tree}"],text=True).strip()
        reuse=find_proof(os.environ["GITHUB_REPOSITORY"],os.environ["GITHUB_SHA"],tree)
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        reuse=False
    with open(os.environ["GITHUB_OUTPUT"],"a") as out:
        out.write("reuse="+str(reuse).lower()+"\n")
    print("Exact tested PR tree confirmed." if reuse else "No matching proof; running full regression.")
