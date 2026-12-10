"""Repository-wide cooperative release mutex using non-force Git ref updates.

Each transition creates a distinct child commit on a dedicated non-deploy ref.
Two contenders observing the same parent cannot both fast-forward to siblings.
No timeout-based stealing: an ambiguous mutation requires operator reconciliation.
"""
import json, uuid
from pages_release import api, blob, canonical, require, tree_at

BRANCH = "ops/web-release-mutex"
REF = "refs/heads/" + BRANCH
STATE = "release-mutex.json"

def current():
    matches = api("git/matching-refs/heads/" + BRANCH)
    exact = [r for r in matches if r["ref"] == REF]
    require(len(exact) <= 1, "ambiguous release mutex ref")
    if not exact:
        return None, None
    sha = exact[0]["object"]["sha"]
    _, entries = tree_at(sha)
    state = json.loads(blob(entries[STATE]))
    require(state.get("schema") == 1 and state.get("state") in ("held", "free"),
            "invalid release mutex state")
    return sha, state

def transition(parent, state, initial_parent):
    # Always unique, including two simultaneous claims of the same candidate.
    state = dict(state, schema=1, nonce=uuid.uuid4().hex)
    tree = api("git/trees", "POST", {"tree": [
        {"path": STATE, "mode": "100644", "type": "blob", "content": canonical(state)}
    ]})["sha"]
    commit = api("git/commits", "POST", {
        "message": "Web release mutex " + state["state"],
        "tree": tree, "parents": [parent or initial_parent]
    })["sha"]
    if parent is None:
        result = api("git/refs", "POST", {"ref": REF, "sha": commit})
    else:
        # Never force. A competitor's sibling commit cannot be fast-forwarded.
        result = api("git/refs/heads/" + BRANCH, "PATCH", {"sha": commit, "force": False})
    require(result.get("ref") == REF and result.get("object", {}).get("sha") == commit,
            "release mutex transition not confirmed; inspect ref")
    return commit

class ReleaseMutex:
    def __init__(self, pr, candidate, base):
        self.target = dict(pr=pr, head=candidate, base=base)
        self.claim = None
        self.ambiguous = False

    def acquire(self):
        parent, state = current()
        require(state is None or state["state"] == "free",
                "release mutex held: " + str(parent) + "; reconcile, do not steal")
        self.claim = transition(parent, dict(self.target, state="held"), self.target["base"])
        return self.claim

    def assert_owned(self):
        sha, state = current()
        require(self.claim is not None and sha == self.claim and state["state"] == "held"
                and all(state.get(k) == v for k, v in self.target.items()),
                "release mutex ownership lost")

    def release(self):
        self.assert_owned()
        transition(self.claim, {"state": "free", "previous": self.claim}, self.target["base"])
        self.claim = None
