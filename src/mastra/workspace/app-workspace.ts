import path from 'node:path';
import type { RequestContext } from '@mastra/core/request-context';
import {
  LocalFilesystem,
  PermissionError,
  Workspace,
  type CopyOptions,
  type FileContent,
  type RemoveOptions,
  type WriteOptions,
} from '@mastra/core/workspace';

/** Request context key holding the app folder of the current run. */
export const APP_DIR = 'factory-app-dir';

/**
 * An app folder where everything can be read but only one subfolder can be written.
 * The limit sits in the filesystem, not in the prompt, so no tool call can get around it.
 */
export class ScopedFilesystem extends LocalFilesystem {
  constructor(
    basePath: string,
    private readonly writable: string,
  ) {
    super({
      basePath,
      instructions: `You are in the app's folder. Use relative paths. You can read every file, and write only inside ${writable}/.`,
    });
  }

  private check(target: string, operation: string, allowFolderItself = false): void {
    const relative = path.relative(path.join(this.basePath, this.writable), path.resolve(this.basePath, target));
    const inside = relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    if (!inside || (relative === '' && !allowFolderItself)) {
      throw new PermissionError(target, `${operation} (only files inside ${this.writable}/ can be changed)`);
    }
  }

  override async writeFile(file: string, content: FileContent, options?: WriteOptions) {
    this.check(file, 'write');
    return super.writeFile(file, content, options);
  }
  override async appendFile(file: string, content: FileContent) {
    this.check(file, 'append');
    return super.appendFile(file, content);
  }
  override async deleteFile(file: string, options?: RemoveOptions) {
    this.check(file, 'delete');
    return super.deleteFile(file, options);
  }
  override async copyFile(from: string, to: string, options?: CopyOptions) {
    this.check(to, 'copy');
    return super.copyFile(from, to, options);
  }
  override async moveFile(from: string, to: string, options?: CopyOptions) {
    this.check(from, 'move');
    this.check(to, 'move');
    return super.moveFile(from, to, options);
  }
  override async mkdir(folder: string, options?: { recursive?: boolean }) {
    this.check(folder, 'mkdir', true);
    return super.mkdir(folder, options);
  }
  override async rmdir(folder: string, options?: RemoveOptions) {
    this.check(folder, 'rmdir');
    return super.rmdir(folder, options);
  }
}

/**
 * Workspace for an agent that writes to one subfolder of the run's app. Outside a factory run
 * (chatting in Studio or the office) there is no app folder, so the agent gets no file tools.
 */
export function appWorkspace(id: string, writable: 'src' | 'tests') {
  return ({ requestContext }: { requestContext: RequestContext }) => {
    const appDir = requestContext.get(APP_DIR) as string | undefined;
    if (!appDir) return undefined;
    // No sandbox, so there is no shell tool either.
    return new Workspace({ id, name: id, filesystem: new ScopedFilesystem(appDir, writable) });
  };
}
