/**
 * Web IDE Service
 * Complete web-based VS Code-like IDE integration
 */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const util = require('util');
const execFilePromise = util.promisify(execFile);
const logger = require('../utils/logger');

const WORKSPACE_DIR = path.resolve(process.env.WORKSPACE_DIR || './workspaces');

const createError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const getUserRoot = (userId) => {
  const uid = String(userId || '').trim();
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) {
    throw createError('Invalid user ID', 400);
  }
  return path.resolve(WORKSPACE_DIR, uid);
};

const resolveUserPath = (userId, relPath) => {
  const userRoot = getUserRoot(userId);
  const cleanRel = String(relPath || '').replace(/^[/\\]+/, '');
  if (!cleanRel || cleanRel.split(/[/\\]/).includes('..')) {
    throw createError('Access denied', 403);
  }
  const fullPath = path.resolve(userRoot, cleanRel);
  if (fullPath !== userRoot && !fullPath.startsWith(userRoot + path.sep)) {
    throw createError('Access denied', 403);
  }
  return fullPath;
};

const assertSafeProjectName = (projectName) => {
  const clean = String(projectName || '').trim();
  if (!clean || !/^[a-zA-Z0-9._-]+$/.test(clean) || clean === '.' || clean === '..') {
    throw createError('Invalid project name', 400);
  }
  return clean;
};

/**
 * Create workspace for user
 */
const createWorkspace = async (userId, projectName) => {
  try {
    const safeName = assertSafeProjectName(projectName);
    const workspacePath = resolveUserPath(userId, safeName);

    if (!fs.existsSync(workspacePath)) {
      fs.mkdirSync(workspacePath, { recursive: true });
    }

    // Create .gitignore
    const gitignore = `node_modules/\n.env\n.DS_Store\n*.log\n`;
    fs.writeFileSync(path.join(workspacePath, '.gitignore'), gitignore);

    // Create package.json template
    const packageJson = {
      name: safeName,
      version: '1.0.0',
      description: 'Web IDE Project',
      main: 'index.js',
      scripts: {
        start: 'node index.js',
        dev: 'nodemon index.js',
      },
      keywords: [],
      author: '',
      license: 'ISC',
    };
    fs.writeFileSync(
      path.join(workspacePath, 'package.json'),
      JSON.stringify(packageJson, null, 2)
    );

    // Create README
    const readme = `# ${safeName}\n\nWeb IDE Project\n`;
    fs.writeFileSync(path.join(workspacePath, 'README.md'), readme);

    logger.info(`Workspace created: ${workspacePath}`);

    return {
      workspacePath,
      projectName: safeName,
      userId: String(userId),
      createdAt: new Date(),
    };
  } catch (error) {
    logger.error(`Workspace creation error: ${error.message}`);
    throw error.statusCode ? error : createError('Failed to create workspace', 500);
  }
};

/**
 * Get workspace files structure
 */
const getWorkspaceStructure = async (userId, projectName) => {
  try {
    const safeName = assertSafeProjectName(projectName);
    const userRoot = getUserRoot(userId);
    const workspacePath = resolveUserPath(userId, safeName);

    if (!fs.existsSync(workspacePath)) {
      throw createError('Workspace not found', 404);
    }

    const structure = buildFileTree(workspacePath, 5, 0, userRoot);

    return {
      path: workspacePath,
      structure,
    };
  } catch (error) {
    logger.error(`Get structure error: ${error.message}`);
    throw error;
  }
};

/**
 * Build file tree recursively
 */
const buildFileTree = (dir, maxDepth = 5, currentDepth = 0, userRoot = WORKSPACE_DIR) => {
  if (currentDepth >= maxDepth) return null;

  try {
    const files = fs.readdirSync(dir);
    const tree = [];

    files.forEach((file) => {
      if (file.startsWith('.')) return;

      const fullPath = path.join(dir, file);
      const stat = fs.statSync(fullPath);
      const relativePath = path.relative(userRoot, fullPath).replace(/\\/g, '/');

      if (stat.isDirectory()) {
        tree.push({
          name: file,
          type: 'directory',
          path: relativePath,
          children: buildFileTree(fullPath, maxDepth, currentDepth + 1, userRoot),
        });
      } else {
        tree.push({
          name: file,
          type: 'file',
          path: relativePath,
          size: stat.size,
        });
      }
    });

    return tree;
  } catch (error) {
    logger.error(`Build file tree error: ${error.message}`);
    return null;
  }
};

/**
 * Read file content
 */
const readFile = async (userId, filePath) => {
  try {
    const fullPath = resolveUserPath(userId, filePath);

    if (!fs.existsSync(fullPath)) {
      throw createError('File not found', 404);
    }

    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      throw createError('Path is a directory', 400);
    }

    const content = fs.readFileSync(fullPath, 'utf-8');
    const language = getLanguageFromExtension(path.extname(fullPath));

    return {
      path: filePath,
      content,
      language,
      size: stat.size,
      modified: stat.mtime,
    };
  } catch (error) {
    logger.error(`Read file error: ${error.message}`);
    throw error;
  }
};

/**
 * Write file content
 */
const writeFile = async (userId, filePath, content) => {
  try {
    const fullPath = resolveUserPath(userId, filePath);

    // Create directory if needed
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(fullPath, content, 'utf-8');

    logger.info(`File written: ${filePath}`);

    return {
      path: filePath,
      size: content.length,
      modified: new Date(),
    };
  } catch (error) {
    logger.error(`Write file error: ${error.message}`);
    throw error.statusCode ? error : createError('Failed to write file', 500);
  }
};

/**
 * Delete file or directory
 */
const deleteFileOrDir = async (userId, filePath) => {
  try {
    const fullPath = resolveUserPath(userId, filePath);

    if (!fs.existsSync(fullPath)) {
      throw createError('Path not found', 404);
    }

    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      fs.rmSync(fullPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(fullPath);
    }

    logger.info(`Deleted: ${filePath}`);

    return {
      path: filePath,
      deleted: true,
    };
  } catch (error) {
    logger.error(`Delete error: ${error.message}`);
    throw error;
  }
};

/**
 * Create new file
 */
const createFile = async (userId, filePath, content = '') => {
  try {
    const fullPath = resolveUserPath(userId, filePath);

    if (fs.existsSync(fullPath)) {
      throw createError('File already exists', 409);
    }

    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(fullPath, content, 'utf-8');

    logger.info(`File created: ${filePath}`);

    return {
      path: filePath,
      created: true,
      size: content.length,
    };
  } catch (error) {
    logger.error(`Create file error: ${error.message}`);
    throw error;
  }
};

/**
 * Create new directory
 */
const createDirectory = async (userId, dirPath) => {
  try {
    const fullPath = resolveUserPath(userId, dirPath);

    if (fs.existsSync(fullPath)) {
      throw createError('Directory already exists', 409);
    }

    fs.mkdirSync(fullPath, { recursive: true });

    logger.info(`Directory created: ${dirPath}`);

    return {
      path: dirPath,
      created: true,
    };
  } catch (error) {
    logger.error(`Create directory error: ${error.message}`);
    throw error;
  }
};

/**
 * Search files by name or content
 */
const searchFiles = async (userId, projectName, query, searchContent = false) => {
  try {
    const safeName = assertSafeProjectName(projectName);
    const workspacePath = resolveUserPath(userId, safeName);
    if (!fs.existsSync(workspacePath)) {
      throw createError('Workspace not found', 404);
    }
    const cleanQuery = String(query || '').toLowerCase();
    const results = [];

    const searchDir = (dir, depth = 0) => {
      if (depth > 10 || results.length > 100) return;

      const files = fs.readdirSync(dir);
      files.forEach((file) => {
        if (file.startsWith('.')) return;

        const fullPath = path.join(dir, file);
        const relativePath = path.relative(workspacePath, fullPath).replace(/\\/g, '/');

        try {
          const stat = fs.statSync(fullPath);

          // Search by filename
          if (file.toLowerCase().includes(cleanQuery)) {
            results.push({
              type: stat.isDirectory() ? 'directory' : 'file',
              path: relativePath,
              name: file,
            });
          }

          // Search by content
          if (searchContent && stat.isFile() && isTextFile(file)) {
            const content = fs.readFileSync(fullPath, 'utf-8');
            if (content.toLowerCase().includes(cleanQuery)) {
              results.push({
                type: 'content',
                path: relativePath,
                preview: content.substring(0, 100),
              });
            }
          }

          if (stat.isDirectory()) {
            searchDir(fullPath, depth + 1);
          }
        } catch (e) {
          // Ignore read errors
        }
      });
    };

    searchDir(workspacePath);

    return {
      query,
      results,
      count: results.length,
    };
  } catch (error) {
    logger.error(`Search error: ${error.message}`);
    throw error.statusCode ? error : createError('Search failed', 500);
  }
};

/**
 * Get language from file extension
 */
const getLanguageFromExtension = (ext) => {
  const languageMap = {
    '.js': 'javascript',
    '.jsx': 'jsx',
    '.ts': 'typescript',
    '.tsx': 'tsx',
    '.py': 'python',
    '.java': 'java',
    '.cpp': 'cpp',
    '.c': 'c',
    '.cs': 'csharp',
    '.php': 'php',
    '.rb': 'ruby',
    '.go': 'go',
    '.rs': 'rust',
    '.html': 'html',
    '.css': 'css',
    '.scss': 'scss',
    '.json': 'json',
    '.xml': 'xml',
    '.yaml': 'yaml',
    '.yml': 'yaml',
    '.md': 'markdown',
    '.sql': 'sql',
    '.sh': 'shell',
    '.dockerfile': 'dockerfile',
  };

  return languageMap[ext.toLowerCase()] || 'plaintext';
};

/**
 * Check if file is text
 */
const isTextFile = (filename) => {
  const textExtensions = [
    'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'cpp', 'c', 'cs', 'php', 'rb', 'go', 'rs',
    'html', 'css', 'scss', 'json', 'xml', 'yaml', 'yml', 'md', 'sql', 'sh', 'txt', 'dockerfile',
  ];

  const ext = path.extname(filename).substring(1).toLowerCase();
  return textExtensions.includes(ext);
};

/**
 * Export workspace as ZIP
 */
const exportWorkspace = async (userId, projectName) => {
  try {
    const safeName = assertSafeProjectName(projectName);
    const workspacePath = resolveUserPath(userId, safeName);
    if (!fs.existsSync(workspacePath)) {
      throw createError('Workspace not found', 404);
    }
    const zipPath = resolveUserPath(userId, `${safeName}.tar.gz`);
    await execFilePromise('tar', ['-czf', zipPath, '-C', workspacePath, '.']);
    logger.info(`Export created for ${safeName}`);

    return {
      projectName: safeName,
      zipPath,
      status: 'ready',
    };
  } catch (error) {
    logger.error(`Export error: ${error.message}`);
    throw error.statusCode ? error : createError('Export failed', 500);
  }
};

module.exports = {
  createWorkspace,
  getWorkspaceStructure,
  readFile,
  writeFile,
  deleteFileOrDir,
  createFile,
  createDirectory,
  searchFiles,
  exportWorkspace,
  getLanguageFromExtension,
};
