import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { glabConfigHosts } from "../src/core/issueFetch.ts";
import {
  githubFacts, gitlabChildPaths, gitlabChildren, gitlabFacts, gitlabPaths, withTotal, issueContext, issueRef, issueUrl, keyFromUrl, parseIssueKey, parseRemote, shortKey,
} from "../src/core/issues.ts";
import { createMarkup, findTickets, ticketMentions } from "../src/core/markup.ts";
import { readRecords, writeRecord } from "../src/core/ticketStore.ts";
import { emptyRecord, formatRecord, parseRecord, ticketLink } from "../src/core/tickets.ts";
import type { MarkupSettings, Snapshot } from "../src/core/types.ts";

const github = issueContext("git@github.com:Beaglefoot/hitm-ide.git", ["gitlab.example.com"]);
const gitlab = issueContext("git@gitlab.example.com:data/etl/airflow.git", ["gitlab.example.com"]);
const settingsOf = (issues = github): MarkupSettings => ({ ticketUrl: "https://jira/browse/{key}", ticketPrefixes: [], issues });

test("origin URLs in their usual shapes", () => {
  const want = { host: "github.com", path: "o/r" };
  assert.deepEqual(parseRemote("git@github.com:o/r.git"), want);
  assert.deepEqual(parseRemote("https://github.com/o/r.git"), want);
  assert.deepEqual(parseRemote("https://user@github.com/o/r"), want);
  assert.deepEqual(parseRemote("ssh://git@gitlab.example.com:2222/g/sub/p.git"), { host: "gitlab.example.com", path: "g/sub/p" });
  assert.equal(parseRemote("not a remote"), undefined);
});

test("origin counts only on github.com or a host glab is logged in to", () => {
  assert.deepEqual(github.origin, { host: "github.com", path: "Beaglefoot/hitm-ide", forge: "github" });
  assert.equal(gitlab.origin?.forge, "gitlab");
  assert.equal(issueContext("git@gitlab.other.org:g/p.git", ["gitlab.example.com"]).origin, undefined);
  assert.equal(issueContext(undefined, []).origin, undefined);
});

test("references name keys on origin's host; a bare one is marked bare", () => {
  assert.deepEqual(issueRef("#12", github), { key: "github.com/Beaglefoot/hitm-ide#12", bare: true });
  assert.deepEqual(issueRef("cli/cli#7", github), { key: "github.com/cli/cli#7", bare: false });
  // GitHub has no merge requests, and its repositories are owner/repo.
  assert.equal(issueRef("!4", github), undefined);
  assert.equal(issueRef("a/b/c#4", github), undefined);
  assert.deepEqual(issueRef("!4", gitlab), { key: "gitlab.example.com/data/etl/airflow!4", bare: true });
  assert.deepEqual(issueRef("data/other#4", gitlab), { key: "gitlab.example.com/data/other#4", bare: false });
  // Only a link reaches another host.
  assert.deepEqual(issueRef("https://github.com/cli/cli/pull/9", gitlab), { key: "github.com/cli/cli#9", bare: false });
  assert.equal(issueRef("#1", issueContext(undefined, [])), undefined);
});

test("links to issues, pulls, merge requests, work items and epics", () => {
  const hosts = github.hosts;
  assert.equal(keyFromUrl("https://github.com/o/r/issues/3", hosts), "github.com/o/r#3");
  assert.equal(keyFromUrl("https://github.com/o/r/pull/3#discussion", hosts), "github.com/o/r#3");
  assert.equal(keyFromUrl("https://gitlab.example.com/g/p/-/issues/5", hosts), "gitlab.example.com/g/p#5");
  assert.equal(keyFromUrl("https://gitlab.example.com/g/p/-/work_items/5", hosts), "gitlab.example.com/g/p#5");
  assert.equal(keyFromUrl("https://gitlab.example.com/g/p/-/merge_requests/6", hosts), "gitlab.example.com/g/p!6");
  assert.equal(keyFromUrl("https://gitlab.example.com/groups/g/sub/-/epics/2", hosts), "gitlab.example.com/g/sub&2");
  assert.equal(keyFromUrl("https://unknown.host/g/p/-/issues/5", hosts), undefined);
  assert.equal(keyFromUrl("https://github.com/o/r/blob/main/x.ts", hosts), undefined);
});

test("a key's own page, and how it is shown", () => {
  assert.equal(issueUrl("github.com/o/r#3"), "https://github.com/o/r/issues/3");
  assert.equal(issueUrl("gitlab.example.com/g/p!6"), "https://gitlab.example.com/g/p/-/merge_requests/6");
  assert.equal(issueUrl("gitlab.example.com/g&2"), "https://gitlab.example.com/groups/g/-/epics/2");
  assert.equal(shortKey("github.com/Beaglefoot/hitm-ide#12", github), "#12");
  assert.equal(shortKey("github.com/cli/cli#7", github), "cli/cli#7");
  assert.equal(shortKey("gitlab.example.com/g/p#5", github), "gitlab.example.com/g/p#5");
  assert.equal(shortKey("PLT-1", github), "PLT-1");
  // An issue opens its own page; hitm.ticketUrl is the tracker's.
  assert.equal(ticketLink("github.com/o/r#3", "https://jira/browse/{key}"), "https://github.com/o/r/issues/3");
  assert.equal(ticketLink("PLT-1", "https://jira/browse/{key}"), "https://jira/browse/PLT-1");
});

const snapshot: Snapshot = { sessionId: "s", project: "/p", terms: [], decisions: [], documents: [{ key: "docs/notes.md#12", file: "docs/notes.md", text: "12", path: "/p/docs/notes.md", line: 1 }] } as unknown as Snapshot;

test("markup: bare, qualified and linked issues are tickets; a bare one is marked bare", () => {
  const markup = createMarkup(settingsOf());
  const html = markup.render("See #12, cli/cli#7 and https://github.com/o/r/pull/9.", snapshot);
  assert.match(html, /class="ref ref-ticket ref-bare" data-kind="ticket" data-key="github.com\/Beaglefoot\/hitm-ide#12" data-url="https:\/\/github.com\/Beaglefoot\/hitm-ide\/issues\/12"[^>]*>#12</);
  assert.match(html, /class="ref ref-ticket" data-kind="ticket" data-key="github.com\/cli\/cli#7"[^>]*>cli\/cli#7</);
  assert.match(html, /data-key="github.com\/o\/r#9"[^>]*>https:\/\/github.com\/o\/r\/pull\/9</);
  assert.doesNotMatch(html, /<a /);
});

test("markup: no issues outside a repository, and entities, code and headings stay as they are", () => {
  const outside = createMarkup({ ticketUrl: "", ticketPrefixes: [], issues: issueContext(undefined, []) });
  assert.doesNotMatch(outside.render("See #12.", snapshot), /ref-ticket/);
  const markup = createMarkup(settingsOf());
  assert.doesNotMatch(markup.render("a&#35;12 and `#12` and ##12", snapshot), /ref-ticket/);
  assert.doesNotMatch(markup.render("GitHub has no !12 merge requests", snapshot), /ref-ticket/);
  // A project file's heading, not an issue in a repository called docs/notes.md.
  assert.doesNotMatch(markup.render("See docs/notes.md#12.", snapshot), /ref-ticket/);
});

test("finding tickets: bare ones in prose only, and how each was first written", () => {
  const s = settingsOf();
  assert.deepEqual(ticketMentions("PLT-1 and #12, then cli/cli#7 and `#3`\n```\ncolor: #333\n```", { ...s, ticketPrefixes: ["PLT"] }), [
    { key: "PLT-1", raw: "PLT-1", bare: false },
    { key: "github.com/Beaglefoot/hitm-ide#12", raw: "#12", bare: true },
    { key: "github.com/cli/cli#7", raw: "cli/cli#7", bare: false },
  ]);
  // Written in full anywhere, it is not bare.
  assert.deepEqual(ticketMentions("#12 is Beaglefoot/hitm-ide#12", s).map((m) => m.bare), [false]);
  assert.deepEqual(findTickets("#12 and cli/cli#7", s, () => false), ["github.com/cli/cli#7"]);
});

test("a GitHub issue: state with its reason, type, parent, sub-issues and closing pulls", () => {
  const read = githubFacts(
    {
      data: {
        repository: {
          issueOrPullRequest: {
            __typename: "Issue",
            title: "Fork flag",
            state: "CLOSED",
            stateReason: "NOT_PLANNED",
            url: "https://github.com/cli/cli/issues/10000",
            body: "It fails.",
            issueType: { name: "Bug" },
            parent: { url: "https://github.com/cli/cli/issues/1", title: "Epic", state: "OPEN" },
            subIssues: { nodes: [{ url: "https://github.com/cli/cli/issues/2", title: "Part", state: "CLOSED", stateReason: "COMPLETED" }] },
            closedByPullRequestsReferences: { nodes: [{ url: "https://github.com/cli/cli/pull/3", title: "Fix", state: "MERGED" }] },
          },
        },
      },
    },
    github.hosts,
  );
  assert.equal(read.body, "It fails.");
  assert.deepEqual(read.facts, {
    found: true,
    title: "Fork flag",
    status: "Closed as not planned",
    type: "Bug",
    url: "https://github.com/cli/cli/issues/10000",
    links: [
      { kind: "parent", inverse: "sub-issue", key: "github.com/cli/cli#1", title: "Epic", status: "Open", issueType: "Issue" },
      { kind: "sub-issue", inverse: "parent", key: "github.com/cli/cli#2", title: "Part", status: "Closed", issueType: "Issue" },
      { kind: "closed by", inverse: "closes", key: "github.com/cli/cli#3", title: "Fix", status: "Merged", issueType: "Pull request" },
    ],
  });
});

test("a GitHub pull request, and one that does not exist", () => {
  const pr = githubFacts(
    { data: { repository: { issueOrPullRequest: { __typename: "PullRequest", title: "Fix", state: "OPEN", isDraft: true, url: "u", closingIssuesReferences: { nodes: [] } } } } },
    github.hosts,
  );
  assert.equal(pr.facts.status, "Draft");
  assert.equal(pr.facts.type, "Pull request");
  assert.deepEqual(githubFacts({ data: { repository: { issueOrPullRequest: null } }, errors: [{ type: "NOT_FOUND", message: "x" }] }, github.hosts).facts, { found: false });
  assert.throws(() => githubFacts({ errors: [{ type: "FORBIDDEN", message: "no access" }] }, github.hosts), /no access/);
});

test("a GitLab issue: its epic as parent, related issues and the merge requests that close it", () => {
  const key = parseIssueKey("gitlab.example.com/data/etl/airflow#84")!;
  const read = gitlabFacts(
    key,
    {
      item: {
        title: "Conflict is fatal",
        state: "opened",
        issue_type: "issue",
        web_url: "https://gitlab.example.com/data/etl/airflow/-/work_items/84",
        description: "Nothing retries.",
        epic: { iid: 6, title: "Publishing", url: "/groups/data/etl/-/epics/6", state: "opened" },
      },
      related: [{ link_type: "is_blocked_by", web_url: "https://gitlab.example.com/data/other/-/issues/2", title: "Lock", state: "closed", issue_type: "issue" }],
      closing: [{ web_url: "https://gitlab.example.com/data/etl/airflow/-/merge_requests/9", title: "Retry", state: "opened", draft: true }],
    },
    gitlab.hosts,
  );
  assert.deepEqual(read.facts, {
    found: true,
    title: "Conflict is fatal",
    status: "Open",
    type: "Issue",
    url: "https://gitlab.example.com/data/etl/airflow/-/work_items/84",
    links: [
      { kind: "parent", inverse: "child", key: "gitlab.example.com/data/etl&6", title: "Publishing", status: "Open", issueType: "Epic" },
      { kind: "is blocked by", inverse: "blocks", key: "gitlab.example.com/data/other#2", title: "Lock", status: "Closed", issueType: "Issue" },
      { kind: "closed by", inverse: "closes", key: "gitlab.example.com/data/etl/airflow!9", title: "Retry", status: "Draft", issueType: "Merge request" },
    ],
  });
  assert.deepEqual(gitlabPaths(key), {
    item: "projects/data%2Fetl%2Fairflow/issues/84",
    related: "projects/data%2Fetl%2Fairflow/issues/84/links",
    closing: "projects/data%2Fetl%2Fairflow/issues/84/closed_by",
  });
  assert.deepEqual(gitlabPaths(parseIssueKey("gitlab.example.com/data&6")!), { item: "groups/data/epics/6" });
});

test("a GitLab merge request: merged, and the issues it closes", () => {
  const read = gitlabFacts(
    parseIssueKey("gitlab.example.com/g/p!9")!,
    { item: { title: "Retry", state: "merged", web_url: "w" }, closing: [{ web_url: "https://gitlab.example.com/g/p/-/issues/84", title: "Conflict", state: "closed" }] },
    gitlab.hosts,
  );
  assert.equal(read.facts.status, "Merged");
  assert.deepEqual(read.facts.links, [{ kind: "closes", inverse: "closed by", key: "gitlab.example.com/g/p#84", title: "Conflict", status: "Closed", issueType: "Issue" }]);
});

test("glab's hosts, from its settings file", () => {
  const yaml = "git_protocol: ssh\nhosts:\n    gitlab.com:\n        api_protocol: https\n    gitlab.example.com:\n        token: x\n        user: me\nother: 1\n";
  assert.deepEqual(glabConfigHosts(yaml), ["gitlab.com", "gitlab.example.com"]);
});

test("an issue's record keeps its key, under a file name without slashes", () => {
  const dir = mkdtempSync(join(tmpdir(), "hitm-issues-"));
  const r = { ...emptyRecord("github.com/o/r#3"), links: [{ kind: "closed by", key: "github.com/o/r#4" }] };
  assert.deepEqual(parseRecord(formatRecord(r)), r);
  writeRecord(dir, r);
  assert.ok(readdirSync(dir).includes("github.com+o+r#3.md"));
  assert.deepEqual(readRecords(dir).get("github.com/o/r#3"), r);
});

test("a GitLab epic's children: its issues and child epics, with the count past one page", () => {
  const k = parseIssueKey("gitlab.example.com/data/etl&6")!;
  assert.deepEqual(gitlabChildPaths(k, 100), {
    issues: "groups/data%2Fetl/epics/6/issues?per_page=100",
    epics: "groups/data%2Fetl/epics/6/epics?per_page=100",
  });
  const facts = gitlabChildren(
    {
      issues: {
        items: [{ web_url: "https://gitlab.example.com/data/etl/airflow/-/issues/3", title: "Retry", state: "opened", issue_type: "issue" }],
        total: 120,
      },
      epics: { items: [{ web_url: "https://gitlab.example.com/groups/data/etl/-/epics/7", title: "Sub", state: "closed" }] },
    },
    gitlab.hosts,
  );
  assert.deepEqual(facts.children.map((c) => [c.key, c.status, c.issueType]), [
    ["gitlab.example.com/data/etl/airflow#3", "Open", "Issue"],
    ["gitlab.example.com/data/etl&7", "Closed", "Epic"],
  ]);
  assert.equal(facts.total, 121);
});

test("a REST answer read with its headers gives X-Total and the body", () => {
  const out = "HTTP/2.0 200 OK\r\nContent-Type: application/json\r\nX-Total: 42\r\n\r\n[{\"iid\":1}]";
  assert.deepEqual(withTotal(out), { json: [{ iid: 1 }], total: 42 });
  assert.deepEqual(withTotal("[]"), { json: [] });
});
