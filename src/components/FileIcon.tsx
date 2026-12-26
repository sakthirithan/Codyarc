import {
  File,
  FileText,
  FileCode,
  Braces,
  CodeXml,
  Hash,
  BookOpen,
  Database,
  GitBranch,
  Container,
  Settings2,
  Coffee,
  Atom,
  FileType,
  type LucideIcon,
} from 'lucide-react'
const groups: [string, LucideIcon, string][] = [
  ['js mjs cjs', FileCode, 'yellow'],
  ['ts mts cts', FileType, 'blue'],
  ['jsx tsx', Atom, 'sky'],
  ['html htm', CodeXml, 'orange'],
  ['css scss less', Hash, 'violet'],
  ['json jsonc', Braces, 'amber'],
  ['py pyw', FileCode, 'blue'],
  ['java', Coffee, 'orange'],
  ['c h', CodeXml, 'blue'],
  ['cc cpp hpp', CodeXml, 'violet'],
  ['md mdx', BookOpen, 'muted'],
  ['sql', Database, 'teal'],
  ['yaml yml', FileText, 'red'],
  ['gitignore gitattributes gitmodules', GitBranch, 'orange'],
  ['dockerfile dockerignore', Container, 'blue'],
  ['ini toml env config', Settings2, 'muted'],
  ['txt', FileText, 'muted'],
]
export function FileIcon({ path }: { path: string }) {
  const name = path.split('/').pop()!.toLowerCase(),
    ext = name.split('.').pop()!
  const [, Icon, tone] = groups.find(([extensions]) => extensions.split(' ').includes(ext)) ?? [
    '',
    File,
    'muted',
  ]
  return <Icon data-file={ext} className={'fileIcon ' + tone} size={15} aria-hidden="true" />
}
