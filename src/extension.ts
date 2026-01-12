import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
  console.log('Congratulations, your extension "prisma-lens" is now active!');

  const disposable = vscode.commands.registerCommand(
    'prisma-lens.helloWorld',
    async () => {
      vscode.window.showInformationMessage('Hello World from Prisma Lens!');

      const roots = vscode.workspace.workspaceFolders;
      if (!roots?.length) {
        vscode.window.showInformationMessage('no workspace found');
        return;
      }

      const foundFiles = await vscode.workspace.findFiles(
        '**/schema.prisma',
        '**/node_modules/**',
        20
      );

      if (!foundFiles.length) {
        vscode.window.showInformationMessage('no schema.prisma found');
        return;
      }

      // MVP: nimm das erste schema.prisma
      const bytes = await vscode.workspace.fs.readFile(foundFiles[0]);
      const schema = new TextDecoder('utf-8').decode(bytes);

      // model <Name> {
      const modelRegex = /^\s*model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/gm;

      const doc = await vscode.workspace.openTextDocument(foundFiles[0]);

      let m: RegExpExecArray | null;
      const modelIndex = new Map<
        string,
        { uri: vscode.Uri; pos: vscode.Position }
      >();

      while ((m = modelRegex.exec(schema)) !== null) {
        const modelName = m[1]; // z.B. "SiteConfig"
        const accessor = modelName[0].toLowerCase() + modelName.slice(1); // "siteConfig"

        const pos = doc.positionAt(m.index); // Position der "model ..." Zeile im schema doc
        modelIndex.set(accessor.toLowerCase(), { uri: foundFiles[0], pos });
      }

      const models: string[] = [];
      while ((m = modelRegex.exec(schema)) !== null) {
        models.push(m[1].toLocaleLowerCase());
      }

      console.log('schema:', foundFiles[0].fsPath);
      console.log('models:', modelIndex);

      //   vscode.languages.registerHoverProvider('typescript', {
      //     provideHover(document, position, token) {
      //       return {
      //         contents: ['Hover Content'],
      //       };
      //     },
      //   });
      let sel: vscode.DocumentSelector = {
        scheme: 'file',
        language: 'typescript',
      };

      vscode.languages.registerDefinitionProvider(sel, {
        provideDefinition(document, position) {
          const range = document.getWordRangeAtPosition(position);
          if (!range) {
            return null;
          }

          const word = document.getText(range);
          const modelAccessor = word.toLowerCase();

          if (!models.includes(modelAccessor)) {
            return null;
          }

          const lineText = document.lineAt(position.line).text;
          const wordStart = range.start.character;

          // direkt vor dem Wort muss ein Punkt stehen: ... .siteConfig
          const left = lineText.slice(0, wordStart);
          if (!left.endsWith('.')) {
            return null;
          }

          // Jetzt prüfen wir den "Anker" direkt links vom Punkt:
          // Beispiele die matchen sollen:
          // this.prismaService.client.siteConfig
          // prisma.siteConfig
          // prismaService.client.siteConfig
          //
          // Heuristik: Der Teil links vom Punkt muss auf einen erlaubten "client anchor" enden.
          // Du kannst diese Liste erweitern.
          const anchors = [
            'prisma',
            'client',
            'prismaClient',
            'db',
            'this.prismaService.client',
            'prismaService.client',
            'this.prismaService.client', // doppelt ok
            'this.prisma.client',
            'prisma.client',
          ];

          // Nimm den Chain-Teil links vom letzten Punkt (also ohne den Punkt selbst)
          // left endet auf '.', also entfernen:
          const chainLeft = left.slice(0, -1).trimEnd();

          // Wir schauen, ob chainLeft auf ".<anchor>" oder exakt "<anchor>" endet
          const ok = anchors.some(
            (a) =>
              chainLeft === a ||
              chainLeft.endsWith('.' + a) ||
              chainLeft.endsWith(a) // für lange wie this.prismaService.client
          );

          if (!ok) {
            return null;
          }

          const hit = modelIndex.get(modelAccessor);
          if (!hit) {
            return null;
          }

          // TODO: hier Location zurückgeben
          return new vscode.Location(hit.uri, hit.pos);
        },
      });

      vscode.window.showInformationMessage(
        models.length ? `Found models: ${models.join(', ')}` : 'No models found'
      );
    }
  );

  context.subscriptions.push(disposable);
}

export function deactivate() {}
