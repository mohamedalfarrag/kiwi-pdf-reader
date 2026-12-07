# Releasing KIWI PDF Reader

Releases are built by GitHub Actions. You do not need to build the installer on your own computer, although you can.

## First-time setup on GitHub

1. Create an empty repository on GitHub, for example `kiwi-pdf-reader` (no README, license or .gitignore; the project already has them).
2. In this folder, connect and push:

   ```powershell
   git remote add origin https://github.com/mohamedalfarrag/kiwi-pdf-reader.git
   git push -u origin main
   ```

3. If you fork or move the project, update the GitHub address in `package.json` (`homepage`, `repository`), `README.md`, `README.ar.md` and `CONTRIBUTING.md`.
4. In **Settings > Actions > General > Workflow permissions**, keep "Read repository contents" as the default. The release workflow asks for write access itself (`permissions: contents: write`).

## Publishing a release (automatic)

1. Update the version in `package.json` (and `package-lock.json`):

   ```powershell
   npm version 1.0.1 --no-git-tag-version
   ```

2. Commit the change:

   ```powershell
   git commit -am "Release 1.0.1"
   git push
   ```

3. Create and push a tag with the same version, prefixed with `v`:

   ```powershell
   git tag v1.0.1
   git push origin v1.0.1
   ```

4. The **Release** workflow (`.github/workflows/release.yml`) starts. It:
   - checks that the tag matches the version in `package.json`,
   - builds the Windows installer,
   - creates a GitHub release named "KIWI PDF Reader v1.0.1" with generated release notes,
   - attaches `KIWI-PDF-Reader-Setup-1.0.1.exe`.

5. Open the release on the **Releases** page, edit the notes if you like (for example, add a short Arabic summary), and share the link.

## Publishing a release (manually)

If you prefer to build locally:

```powershell
npm ci
npm run dist
```

Then on GitHub: **Releases > Draft a new release**, choose or create the tag (for example `v1.0.1`), write the notes, drag `dist\KIWI-PDF-Reader-Setup-1.0.1.exe` into the assets area, and click **Publish release**.

With the GitHub CLI the same thing is:

```powershell
gh release create v1.0.1 dist\KIWI-PDF-Reader-Setup-1.0.1.exe --title "KIWI PDF Reader v1.0.1" --generate-notes
```

## Test builds

Every push to `main` and every pull request runs the **Build** workflow. The installer is available for 14 days under the workflow run's **Artifacts** section, which is handy for testing before a release.

## Code signing

The installer is not signed, so Windows SmartScreen warns people the first time they run it. To remove the warning, sign the app with a code-signing certificate (for example from a certificate authority, or Azure Trusted Signing):

1. Add the certificate to the repository secrets: `CSC_LINK` (the base64-encoded `.pfx`) and `CSC_KEY_PASSWORD`.
2. In both workflows, remove `CSC_IDENTITY_AUTO_DISCOVERY: "false"` and pass the secrets as environment variables:

   ```yaml
   env:
     CSC_LINK: ${{ secrets.CSC_LINK }}
     CSC_KEY_PASSWORD: ${{ secrets.CSC_KEY_PASSWORD }}
   ```

electron-builder then signs `KIWI.exe`, the installer and the uninstaller automatically. Never commit a certificate to the repository.

## Editions and maintenance branches

Each minor version is a standalone edition (see [VERSIONS.md](VERSIONS.md)), so older editions stay downloadable and can still get fixes:

- `main` holds the newest edition.
- `release/1.0`, `release/1.1`, … each hold one edition. Create the branch from the edition's tag when the next edition is released, for example `git branch release/1.1 v1.1.0`.
- To fix an older edition, commit the fix on its branch (cherry-pick it from `main` if it is already there), bump the patch version (`1.0.1`) and push a tag `v1.0.1` from that branch. The release workflow builds it like any other release.
- Each edition sets `kiwiEdition` in `package.json` (`lite`, `reader`, `study`), which the About window shows next to the version. When a patch for an older edition is published after a newer edition, edit the release on GitHub so the newest edition stays marked **Latest**.
- Update the table in [VERSIONS.md](VERSIONS.md) and both READMEs when a new edition is added.
