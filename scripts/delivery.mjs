const topic = /^(feature|fix|hotfix)\/[a-z0-9]+(?:-[a-z0-9]+)*$/
const conventional =
  /^(feat|fix|docs|test|refactor|perf|chore|build|ci|style|revert)(\([a-zA-Z0-9._/-]+\))?!?: \S.*$/

export function validateRoute({
  PR_BASE: base,
  PR_HEAD: head,
  PR_SOURCE: source,
  PR_DESTINATION: destination,
}) {
  if (!source || source !== destination) throw new Error('Use a branch in this repository.')
  if (base === 'main' && head === 'develop') return
  if (base === 'develop' && topic.test(head)) return
  throw new Error('Open feature/*, fix/* or hotfix/* against develop. Only develop may target main.')
}

export function validateSubjects(subjects) {
  if (!subjects.length) throw new Error('No non-merge commits found.')
  const invalid = subjects.findIndex((subject) => !conventional.test(subject))
  if (invalid !== -1)
    throw new Error('Use Conventional Commits. Invalid subject at position ' + (invalid + 1))
}
