# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

## Feature specifications

Feature requests and implementation slices are documented under [`specs/`](./specs/README.md). Follow [`AGENTS.md`](./AGENTS.md) for the Slack-to-feature workflow and validate each feature's documents with `npm run specs:validate -- specs/<feature-name>`.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Team Workout Buddy cloud sync and GitHub Pages

The app remains local-first. Without valid Supabase configuration, it uses Guest / Offline mode and stores data on the device. Cloud sync is optional and uses only the public Supabase anon/publishable key.

1. Create a Supabase project and run [`supabase/migrations/001_init.sql`](./supabase/migrations/001_init.sql) in its SQL Editor.
2. Create a blank GitHub repository (do not initialize it with a README), then push the local `main` branch:

   ```sh
   git add .
   git commit -m "Initial Team Workout Buddy"
   git branch -M main
   git remote add origin https://github.com/<owner>/<repo>.git
   git push -u origin main
   ```

3. In GitHub, open **Settings → Pages → Build and deployment** and select **GitHub Actions** as the source.
4. If enabling login, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Settings → Secrets and variables → Actions → Variables**. Use only the public anon/publishable key; never put a service-role key in a `VITE_` variable. Without these variables the deployment remains in Guest / Offline mode.
5. Watch the **Actions** run for the deployed URL, `https://<owner>.github.io/<repo>/`. Add that URL to Supabase **Authentication → URL Configuration** as the Site URL and an allowed Redirect URL.

The deployment workflow tests the app, builds with the repository-specific Pages base path, and publishes `dist/`.

## Suggesting exercise videos

Exercise cards can open a prefilled **Suggest a better video** GitHub issue. The selected exercise details and entered suggestion are included automatically; the submitter still confirms that the video is accurate. The issue workflow validates the exercise and YouTube video ID, then opens or updates a pull request that adds the link to `src/data/exercises.json`. A `top_pick` suggestion becomes the primary link; an `alternative` keeps the current primary. Review the pull request before merging. After merge, the normal GitHub Pages deployment publishes the update, so it is not instant.

**Preview locally** saves an override only in that browser's localStorage. **Copy JSON patch** prepares a shareable preview but does not submit anything. Sharing a team-wide update requires a GitHub account to submit the issue; GitHub Actions handles validation and pull-request creation. This adds no app backend, hosting service, auth, or shared database, and changes retain their Git history.

The suggestion workflow needs GitHub Actions enabled with `contents`, `issues`, and `pull-requests` write permissions. If you deploy a fork, update `SUGGESTION_REPOSITORY_URL` in `src/App.tsx` so the issue link points to your repository.
