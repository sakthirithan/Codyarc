# CodyArc development

Use the same workflow for every feature from P0.2 through P2.3. The product's user-project synchronization branches `arc` and `collab` have no role in this repository's delivery process.

1. Check `git status --short --branch` and preserve local work. Start with a clean worktree or use another worktree. Fetch the current integration branch.
2. Create one branch per independently reviewable feature, bug fix or critical fix. Use lowercase kebab-case after `feature/`, `fix/` or `hotfix/`. Never develop on main or develop. Never force-push.

```sh
git switch develop
git pull --ff-only origin develop
git switch -c feature/example-name
```

3. Use small Conventional Commits such as `feat(editor): support offline startup`. Include tests and update the engineering record. Run the commands in the [README](README.md), `node --test scripts/delivery.test.mjs` and `npm audit --audit-level=high`. Keep secrets and real projects out of fixtures.
4. Push with `git push -u origin HEAD`. Open a PR against develop. Include risk, verification evidence and any dependencies. Review the full diff including workflow changes. Resolve conflicts by merging the updated base into the topic, then rerun checks. Do not stack dependent branches before their prerequisites land.
5. Require a passing up-to-date GitHub Actions **checks** job, resolved conversations and an independent approval. A solo author needs another reviewer with write access. Never weaken the rules to self-merge. Use a merge commit to retain the reviewed commits, or use a conventional squash subject.
6. After integration, verify the full suite, migrations where applicable, regression, security and production artifacts on develop. Open a develop → main PR only for a complete release. Merge only after review and checks, then create an annotated version tag on the verified main commit. No automatic deployment or tagging.

Protected branches require the GitHub Actions check named `checks`. Keep that job name stable. Only repository branches are eligible for these integration PRs. Topic commits are validated on the PR range, excluding Git-generated merges. Production readiness still requires human assessment of feature completeness and release evidence.
