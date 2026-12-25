---
id: knowledge-sync
owner: Workspace maintainers
status: draft
last-reviewed: 2026-12-25
---

# Knowledge synchronization

[Source registry](../sources.yaml) contains no monitored records in the starter. Configure approved metadata in the project copy. Source IDs must match the corresponding workspace and source register IDs when initialized. A baseline is the owner's reviewed revision. Record the separate approval reference in the project's source register.

```yaml
sources:
  - id: check-code
    provider: github
    owner: Check team
    repository: example/checks
    ref: main
    path: checks/review
    revision: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  - id: standard
    provider: sharepoint
    owner: Standard owner
    drive: ExampleDrive
    item: ExampleItem
    revision: '"ExampleETag,1"'
```

On a document or capability, use `source_refs: [{id: standard, revision: '"ExampleETag,1"'}]` to pin a source. Legacy citation strings remain readable and are not monitored. Use `facts: {register.review.access: read}` on records asserting the same property. Reuse an identical fact key only for the same subject, scope and version. Health flags conflicting scalar values and baseline mismatches without printing claim text. Proposals should use distinct keys.

## Providers and boundaries

- **GitHub** uses the [latest commit for the configured ref and optional path](https://docs.github.com/en/rest/commits/commits#list-commits). Set `SYNC_GITHUB_TOKEN` with read access to selected repositories. Pin the latest commit that touched that path. An inaccessible or empty result needs investigation.
- **SharePoint** compares the exact [drive item eTag](https://learn.microsoft.com/en-us/graph/api/resources/driveitem) returned by [Microsoft Graph](https://learn.microsoft.com/en-us/graph/api/driveitem-get). Preserve embedded quotes. This detects metadata changes too. Verify file version, approval and clause separately. For local checks supply `SYNC_GRAPH_TOKEN` via an approved environment. Scheduled checks use [application credentials](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow) via `SYNC_TENANT_ID`, `SYNC_CLIENT_ID` and `SYNC_CLIENT_SECRET`. Restrict reads to approved resources. Never commit credentials.
- **Snapshot** supports offline review. Use `provider: snapshot`, ID, owner and a quoted revision as in the [fictional registry](../examples/release-review/sources.yaml). Set `SYNC_SNAPSHOT` to an approved external YAML file containing `generated_at` (ISO-8601 timestamp within 24 hours) and `sources: [{id: DEMO-1, revision: "2"}]`. Both file modification time and recorded timestamps must be within 24 hours. Supply a fresh export on each check. The scheduled job has no snapshot by default and will flag unavailable inputs.

## Operation

Run `npm run check:sources` for live comparison. Only the root registry is contacted. The regular PR checks validate offline, including isolated examples. The [daily workflow](../.github/workflows/sources.yml) runs on main at 05:23 UTC or by manual dispatch. Set repository secrets only for approved providers. No sources means no network reads. Exit 0 means no observed changes, 2 means review required, and 1 means an invalid configuration or unavailable evidence. A failed daily run calls for triage.

The Markdown review checklist links affected documents. The restricted JSON report includes aliases, owner roles and baseline and observed revisions. Keep only metadata approved for repository readers. No response bodies are stored. Download scheduled artifacts within seven days. Use the [knowledge-sync skill](../.agents/skills/knowledge-sync/SKILL.md) with authorized access for clause comparison and a proposed PR. Automation never treats an observed revision as approved. No language model runs in CI. A person or an authorized agent must check prose, diagrams and unstructured dependencies.
