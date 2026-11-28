import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const TEXT_EXTENSIONS: Record<string, string> = {
  '.md': 'markdown',
  '.json': 'json',
  '.txt': 'text',
  '.html': 'html',
  '.htm': 'html',
  '.puml': 'uml',
  '.uml': 'uml',
  '.org': 'org',
  '.groovy': 'groovy',
  '.js': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.py': 'python',
  '.yml': 'yaml',
  '.yaml': 'yaml',
  '.xml': 'xml',
  '.css': 'css',
  '.sql': 'sql',
  '.sh': 'bash',
  '.bat': 'text',
  '.csv': 'text',
  '.properties': 'text',
  '.cfg': 'text',
  '.conf': 'text',
  '.ini': 'text',
  '.log': 'text',
  '.toml': 'text',
  '.gradle': 'groovy',
  '.gsp': 'html',
  '.ftl': 'html',
};

const MAX_FILE_SIZE = 256 * 1024; // 256KB

// The folders of agents-headquarter in the file explorer's order: the shared lobby, then the offices (agents-headquarter/README.md)
const FOLDER_ORDER = ['shared-lobby', 'office-athena', 'office-hephaestus', 'office-hermes', 'office-apollo', 'office-mnemosyne', 'office-pythia'];

const FOLDER_DISPLAY_NAMES: Record<string, string> = {
  'shared-lobby': 'Shared Lobby (documents for all the agents)',
  'office-athena': 'Athena (DataPallas Guru & Data Modeling & Business Analysis Expert)',
  'office-hephaestus': 'Hephaestus (Backend Jobs & ETL & Automation Advisor)',
  'office-hermes': 'Hermes (Grails Guru & Self-Service Portal Advisor)',
  'office-apollo': 'Apollo (Next.js Guru & Modern Web Advisor)',
  'office-mnemosyne': 'Mnemosyne (Data Learning Tutor)',
  'office-pythia': 'Pythia (WordPress CMS Portal Advisor)',
};

/** agents-headquarter: the agents' offices and the shared lobby (mounted at /app/workspace/agents-headquarter; in local dev, _ai-hub/). */
function getHeadquarterDir(): string | null {
  if (fs.existsSync('/app/workspace/agents-headquarter')) return '/app/workspace/agents-headquarter';
  const dev = path.resolve(process.cwd(), '..', 'agents-headquarter');
  return fs.existsSync(dev) ? dev : null;
}

/** A display name for a folder of agents-headquarter that is not in the list: office-<name> as <Name>, else the folder's own name. */
const displayNameOf = (dir: string) => {
  const lc = dir.toLowerCase();
  if (FOLDER_DISPLAY_NAMES[lc]) return FOLDER_DISPLAY_NAMES[lc];
  const name = lc.startsWith('office-') ? dir.slice('office-'.length) : dir;
  return name.charAt(0).toUpperCase() + name.slice(1);
};

function readDirectoryRecursive(
  dirPath: string,
  prefix: string,
  files: Array<{ path: string; type: string; content: string }>,
  maxDepth: number = 5,
  depth: number = 0
): void {
  if (depth > maxDepth) return;
  if (!fs.existsSync(dirPath)) return;

  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      readDirectoryRecursive(fullPath, relativePath, files, maxDepth, depth + 1);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const fileType = TEXT_EXTENSIONS[ext];
      if (!fileType) continue;

      try {
        const stats = fs.statSync(fullPath);
        if (stats.size > MAX_FILE_SIZE) continue;
        const content = fs.readFileSync(fullPath, 'utf-8');
        files.push({ path: relativePath, type: fileType, content });
      } catch {
        // Skip unreadable files
      }
    }
  }
}

export async function GET() {
  try {
    const headquarterDir = getHeadquarterDir();
    if (!headquarterDir) {
      return NextResponse.json({
        files: [],
        message: 'Workspace directory not available',
      });
    }

    const files: Array<{ path: string; type: string; content: string }> = [];
    const agentDirMap: Record<string, string> = {};

    // Scan agents-headquarter/: the shared lobby and each office-<agent>
    if (fs.existsSync(headquarterDir)) {
      try {
        const entries = fs.readdirSync(headquarterDir, { withFileTypes: true });

        // The folders in FOLDER_ORDER, then any others alphabetically
        const folders = entries.filter(e => e.isDirectory() && !e.name.startsWith('.'));
        const ordered = [
          ...FOLDER_ORDER.filter(name => folders.some(d => d.name.toLowerCase() === name)),
          ...folders
            .map(d => d.name.toLowerCase())
            .filter(name => !FOLDER_ORDER.includes(name))
            .sort()
        ];

        for (const folderName of ordered) {
          const entry = folders.find(d => d.name.toLowerCase() === folderName);
          if (!entry) continue;
          const displayName = displayNameOf(entry.name);
          agentDirMap[displayName] = entry.name;
          const fullPath = path.join(headquarterDir, entry.name);
          readDirectoryRecursive(fullPath, `Agents/${displayName}`, files);
        }

        // Top-level files in agents-headquarter/ (README.md)
        for (const entry of entries) {
          if (!entry.isFile()) continue;
          const ext = path.extname(entry.name).toLowerCase();
          const fileType = TEXT_EXTENSIONS[ext];
          if (!fileType) continue;
          const fullPath = path.join(headquarterDir, entry.name);
          try {
            const stats = fs.statSync(fullPath);
            if (stats.size > MAX_FILE_SIZE) continue;
            const content = fs.readFileSync(fullPath, 'utf-8');
            files.push({ path: `Agents/${entry.name}`, type: fileType, content });
          } catch {}
        }
      } catch {}
    }

    return NextResponse.json({ files, agentDirMap });
  } catch (err: any) {
    console.error('Workspace API error:', err);
    return NextResponse.json(
      { error: err?.message || String(err) },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { sourceFsRelPath, destFsRelFolder } = await request.json();

    if (!sourceFsRelPath || !destFsRelFolder) {
      return NextResponse.json({ error: 'Missing source or destination path' }, { status: 400 });
    }

    const headquarterDir = getHeadquarterDir();
    if (!headquarterDir) {
      return NextResponse.json({ error: 'Workspace not available' }, { status: 500 });
    }

    const sourcePath = path.resolve(headquarterDir, sourceFsRelPath);
    const destFolder = path.resolve(headquarterDir, destFsRelFolder);

    // Security: ensure paths stay within agents-headquarter (the folder itself or below it)
    const resolvedHeadquarter = path.resolve(headquarterDir);
    const inside = (p: string) => p === resolvedHeadquarter || p.startsWith(resolvedHeadquarter + path.sep);
    if (!inside(sourcePath) || !inside(destFolder)) {
      return NextResponse.json({ error: 'Path traversal not allowed' }, { status: 403 });
    }

    if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) {
      return NextResponse.json({ error: 'Source file not found' }, { status: 404 });
    }

    if (!fs.existsSync(destFolder) || !fs.statSync(destFolder).isDirectory()) {
      return NextResponse.json({ error: 'Destination folder not found' }, { status: 404 });
    }

    const fileName = path.basename(sourcePath);
    const destPath = path.join(destFolder, fileName);

    if (fs.existsSync(destPath)) {
      return NextResponse.json({ error: 'A file with this name already exists in the destination' }, { status: 409 });
    }

    fs.renameSync(sourcePath, destPath);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Workspace move error:', err);
    return NextResponse.json(
      { error: err?.message || String(err) },
      { status: 500 }
    );
  }
}
